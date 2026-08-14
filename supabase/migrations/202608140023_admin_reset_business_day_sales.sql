alter table public.business_days add column sales_reset_at timestamptz;

drop function if exists public.create_transaction(uuid,public.transaction_type,integer,text);
drop function if exists public.create_transaction(uuid,public.transaction_type,integer,text,uuid);
create function public.create_transaction(
  p_business_day_id uuid,
  p_transaction_type public.transaction_type,
  p_quantity integer,
  p_payment_method text,
  p_client_operation_id uuid,
  p_client_created_at timestamptz default now()
)
returns public.transactions language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();v_day public.business_days;v_price numeric;v_transaction public.transactions;
begin
 if v_user is null or not public.is_active_salesperson(v_user) then raise exception 'Active salesperson required' using errcode='42501';end if;
 if p_client_operation_id is null then raise exception 'Client operation ID is required' using errcode='22023';end if;
 select * into v_transaction from public.transactions where client_operation_id=p_client_operation_id;
 if found then
   if v_transaction.salesperson_id<>v_user then raise exception 'Operation is not accessible' using errcode='42501';end if;
   return v_transaction;
 end if;
 if p_quantity<=0 then raise exception 'Quantity must be greater than zero' using errcode='22023';end if;
 select * into v_day from public.business_days where id=p_business_day_id for update;
 if not found or v_day.status<>'OPEN' then raise exception 'Open business day not found';end if;
 if v_day.sales_reset_at is not null and p_client_created_at<=v_day.sales_reset_at then raise exception 'This offline sale predates an Admin sales reset' using errcode='P0001';end if;
 if v_day.salesperson_id<>v_user or not public.is_assigned_to_booth(v_day.booth_id,v_user,v_day.business_date) then raise exception 'Business day is not accessible' using errcode='42501';end if;
 if not exists(select 1 from public.payment_methods where code=p_payment_method and active) then raise exception 'Invalid payment method';end if;
 v_price:=public.current_print_price();
 insert into public.transactions(business_day_id,booth_id,salesperson_id,transaction_type,quantity,price_per_print,payment_method,client_operation_id)
 values(v_day.id,v_day.booth_id,v_user,p_transaction_type,p_quantity,v_price,p_payment_method,p_client_operation_id)
 on conflict(client_operation_id) where client_operation_id is not null do nothing returning * into v_transaction;
 if v_transaction.id is null then select * into v_transaction from public.transactions where client_operation_id=p_client_operation_id;end if;
 return v_transaction;
end;$$;
revoke all on function public.create_transaction(uuid,public.transaction_type,integer,text,uuid,timestamptz) from public;
grant execute on function public.create_transaction(uuid,public.transaction_type,integer,text,uuid,timestamptz) to authenticated;

create function public.create_transaction(uuid,public.transaction_type,integer,text,uuid)
returns public.transactions language sql volatile security invoker set search_path='' as $$
 select public.create_transaction($1,$2,$3,$4,$5,now());
$$;
revoke all on function public.create_transaction(uuid,public.transaction_type,integer,text,uuid) from public;
grant execute on function public.create_transaction(uuid,public.transaction_type,integer,text,uuid) to authenticated;

create function public.create_transaction(uuid,public.transaction_type,integer,text)
returns public.transactions language sql volatile security invoker set search_path='' as $$
 select public.create_transaction($1,$2,$3,$4,gen_random_uuid(),now());
$$;
revoke all on function public.create_transaction(uuid,public.transaction_type,integer,text) from public;
grant execute on function public.create_transaction(uuid,public.transaction_type,integer,text) to authenticated;

create function public.admin_reset_business_day_sales(p_business_day_id uuid,p_reason text)
returns table(cancelled_transactions bigint,reset_at timestamptz) language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid();v_day public.business_days;v_reason text:=trim(coalesce(p_reason,''));v_count bigint;v_reset_at timestamptz:=now();
begin
 if v_actor is null or not public.is_admin(v_actor) then raise exception 'Active Admin access required' using errcode='42501';end if;
 if length(v_reason)<5 then raise exception 'A reset reason of at least 5 characters is required' using errcode='22023';end if;
 select * into v_day from public.business_days where id=p_business_day_id for update;
 if not found then raise exception 'Business day not found' using errcode='P0002';end if;
 if v_day.status<>'OPEN' then raise exception 'Only open business days can have sales reset' using errcode='P0001';end if;
 update public.business_days set sales_reset_at=v_reset_at where id=p_business_day_id;
 update public.transactions set status='CANCELLED' where business_day_id=p_business_day_id and status='COMPLETED';
 get diagnostics v_count=row_count;
 insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,old_values,new_values,reason)
 values(v_actor,'business_days',p_business_day_id::text,'BUSINESS_DAY_SALES_RESET',jsonb_build_object('completed_transactions',v_count),jsonb_build_object('completed_transactions',0,'cancelled_transactions',v_count,'reset_at',v_reset_at),v_reason);
 return query select v_count,v_reset_at;
end;$$;
revoke all on function public.admin_reset_business_day_sales(uuid,text) from public;
grant execute on function public.admin_reset_business_day_sales(uuid,text) to authenticated;

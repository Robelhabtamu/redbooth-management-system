alter table public.transactions add column client_operation_id uuid;
create unique index transactions_client_operation_id_unique on public.transactions(client_operation_id) where client_operation_id is not null;

drop function if exists public.create_transaction(uuid,public.transaction_type,integer,text);
create function public.create_transaction(p_business_day_id uuid,p_transaction_type public.transaction_type,p_quantity integer,p_payment_method text,p_client_operation_id uuid)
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
 if v_day.salesperson_id<>v_user or not public.is_assigned_to_booth(v_day.booth_id,v_user,v_day.business_date) then raise exception 'Business day is not accessible' using errcode='42501';end if;
 if not exists(select 1 from public.payment_methods where code=p_payment_method and active) then raise exception 'Invalid payment method';end if;
 v_price:=public.current_print_price();
 insert into public.transactions(business_day_id,booth_id,salesperson_id,transaction_type,quantity,price_per_print,payment_method,client_operation_id)
 values(v_day.id,v_day.booth_id,v_user,p_transaction_type,p_quantity,v_price,p_payment_method,p_client_operation_id)
 on conflict(client_operation_id) where client_operation_id is not null do nothing returning * into v_transaction;
 if v_transaction.id is null then select * into v_transaction from public.transactions where client_operation_id=p_client_operation_id;end if;
 return v_transaction;
end;$$;
revoke all on function public.create_transaction(uuid,public.transaction_type,integer,text,uuid) from public;
grant execute on function public.create_transaction(uuid,public.transaction_type,integer,text,uuid) to authenticated;

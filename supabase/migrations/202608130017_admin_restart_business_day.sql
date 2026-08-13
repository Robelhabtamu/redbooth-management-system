alter table public.paper_movements drop constraint if exists paper_movements_quantity_check;
alter table public.paper_movements add constraint paper_movements_quantity_check check ((movement_type='STARTING' and quantity>=0) or (movement_type='ADDITION' and quantity>0));

create or replace function public.admin_restart_business_day(p_business_day_id uuid,p_starting_paper integer,p_reason text)
returns public.business_days language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid();v_day public.business_days;v_updated public.business_days;v_started timestamptz:=now();v_reason text:=trim(coalesce(p_reason,''));v_starting_id uuid;
begin
 if v_actor is null or not public.is_admin(v_actor) then raise exception 'Active Admin access required' using errcode='42501';end if;
 if p_starting_paper is null or p_starting_paper<0 then raise exception 'Starting paper must be zero or greater' using errcode='22023';end if;
 if length(v_reason)<3 then raise exception 'A restart reason is required' using errcode='22023';end if;
 select * into v_day from public.business_days where id=p_business_day_id for update;
 if not found then raise exception 'Business day not found' using errcode='P0002';end if;
 if v_day.status<>'OPEN' then raise exception 'Only open business days can be restarted' using errcode='P0001';end if;
 lock table public.transactions,public.paper_movements,public.faulty_paper_records in share row exclusive mode;
 if exists(select 1 from public.transactions where business_day_id=p_business_day_id) or exists(select 1 from public.paper_movements where business_day_id=p_business_day_id and movement_type='ADDITION') or exists(select 1 from public.faulty_paper_records where business_day_id=p_business_day_id) then raise exception 'This business day already contains operational activity and cannot be restarted' using errcode='P0001';end if;
 select id into v_starting_id from public.paper_movements where business_day_id=p_business_day_id and movement_type='STARTING' for update;
 if v_starting_id is null then insert into public.paper_movements(business_day_id,movement_type,quantity,created_by,created_at) values(p_business_day_id,'STARTING',p_starting_paper,v_actor,v_started);
 else update public.paper_movements set quantity=p_starting_paper,created_by=v_actor,created_at=v_started where id=v_starting_id;end if;
 update public.business_days set starting_paper=p_starting_paper,started_at=v_started,closed_at=null,actual_remaining_paper=null,paper_difference=null,expected_revenue=null,recorded_revenue=null,revenue_difference=null,closing_status=null,closing_notes=null where id=p_business_day_id returning * into v_updated;
 insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,old_values,new_values,reason) values(v_actor,'business_days',p_business_day_id::text,'BUSINESS_DAY_RESTARTED',jsonb_build_object('starting_paper',v_day.starting_paper,'started_at',v_day.started_at),jsonb_build_object('starting_paper',p_starting_paper,'started_at',v_started),v_reason);
 return v_updated;
end;$$;
revoke all on function public.admin_restart_business_day(uuid,integer,text) from public;
grant execute on function public.admin_restart_business_day(uuid,integer,text) to authenticated;

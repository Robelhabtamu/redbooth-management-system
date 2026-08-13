-- Read-only Admin paper projection. Underlying table RLS remains authoritative.
create or replace view public.admin_paper_details with (security_invoker = true) as
select
  bd.id as business_day_id, bd.business_date, bd.started_at, bd.closed_at,
  bd.status as day_status, bd.starting_paper, bd.actual_remaining_paper,
  bd.paper_difference, bd.closing_status,
  b.id as booth_id, b.name as booth_name, b.code as booth_code,
  l.id as location_id, l.name as location_name,
  p.id as salesperson_id, p.full_name as salesperson_name,
  r.total_added_paper as added_paper,
  (bd.starting_paper + r.total_added_paper) as available_paper,
  r.sold_print_count as sold_prints,
  r.total_faulty_paper as faulty_paper,
  r.expected_remaining_paper,
  case
    when bd.status = 'OPEN' then 'OPEN'
    when coalesce(bd.paper_difference, 0) = 0 then 'BALANCED'
    else 'DIFFERENCE'
  end as paper_status
from public.business_days bd
join public.booths b on b.id = bd.booth_id
join public.locations l on l.id = b.location_id
join public.profiles p on p.id = bd.salesperson_id
join public.business_day_reconciliation r on r.business_day_id = bd.id;

revoke all on public.admin_paper_details from anon;
grant select on public.admin_paper_details to authenticated;

create or replace function public.admin_paper_summary(
  p_business_date date,
  p_location_id uuid default null,
  p_booth_id uuid default null
) returns table (
  total_starting_paper bigint,
  total_added_paper bigint,
  total_available_paper bigint,
  total_sold_prints bigint,
  total_faulty_paper bigint,
  balanced_booth_count bigint,
  difference_booth_count bigint
) language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admin access required' using errcode = '42501'; end if;
  return query
  select coalesce(sum(v.starting_paper),0)::bigint, coalesce(sum(v.added_paper),0)::bigint,
    coalesce(sum(v.available_paper),0)::bigint, coalesce(sum(v.sold_prints),0)::bigint,
    coalesce(sum(v.faulty_paper),0)::bigint,
    count(*) filter (where v.paper_status='BALANCED')::bigint,
    count(*) filter (where v.paper_status='DIFFERENCE')::bigint
  from public.admin_paper_details v
  where v.business_date=p_business_date
    and (p_location_id is null or v.location_id=p_location_id)
    and (p_booth_id is null or v.booth_id=p_booth_id);
end;
$$;

revoke all on function public.admin_paper_summary(date,uuid,uuid) from public;
grant execute on function public.admin_paper_summary(date,uuid,uuid) to authenticated;

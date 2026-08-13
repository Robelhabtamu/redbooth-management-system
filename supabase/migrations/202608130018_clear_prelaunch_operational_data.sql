-- One-time pre-launch cleanup. Preserve identities, organization setup, assignments,
-- payment/pricing configuration, categories, accounts, and application settings.
begin;

select set_config('app.audit_reason', 'Pre-launch operational data reset', true);

delete from public.transaction_proofs;
delete from public.paper_movements;
delete from public.faulty_paper_records;
delete from public.transactions;
delete from public.deposits;
delete from public.expenses;
delete from public.business_days;

-- Remove audit history belonging to the discarded test operations. Configuration,
-- user/profile, booth, and settings audit history remains intact.
delete from public.audit_logs
where entity_type in ('business_days', 'transactions', 'expenses', 'deposits')
   or action = 'BUSINESS_DAY_RESTARTED';

do $$
begin
  if exists (select 1 from public.transaction_proofs)
    or exists (select 1 from public.paper_movements)
    or exists (select 1 from public.faulty_paper_records)
    or exists (select 1 from public.transactions)
    or exists (select 1 from public.deposits)
    or exists (select 1 from public.expenses)
    or exists (select 1 from public.business_days)
  then
    raise exception 'Pre-launch operational cleanup did not complete';
  end if;
end;
$$;

commit;

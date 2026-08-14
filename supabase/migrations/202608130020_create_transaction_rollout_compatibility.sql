-- Keep the previous browser contract available while deployed clients roll over.
-- New/offline-capable clients use the five-argument idempotent overload.
create function public.create_transaction(
  p_business_day_id uuid,
  p_transaction_type public.transaction_type,
  p_quantity integer,
  p_payment_method text
)
returns public.transactions language sql volatile security invoker set search_path='' as $$
  select public.create_transaction(
    p_business_day_id,
    p_transaction_type,
    p_quantity,
    p_payment_method,
    gen_random_uuid()
  );
$$;
revoke all on function public.create_transaction(uuid,public.transaction_type,integer,text) from public;
grant execute on function public.create_transaction(uuid,public.transaction_type,integer,text) to authenticated;

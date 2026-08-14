alter table public.transaction_proofs add column client_operation_id uuid;
create unique index transaction_proofs_client_operation_unique on public.transaction_proofs(client_operation_id) where client_operation_id is not null;
create unique index transaction_proofs_one_per_transaction on public.transaction_proofs(transaction_id);

create function public.finalize_transaction_proof(p_transaction_id uuid,p_storage_path text,p_client_operation_id uuid)
returns public.transaction_proofs language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid();v_transaction public.transactions;v_existing public.transaction_proofs;v_proof public.transaction_proofs;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_client_operation_id is null then raise exception 'Client operation ID is required' using errcode='22023';end if;
 if p_storage_path<>p_transaction_id::text||'/'||p_client_operation_id::text||'.jpg' then raise exception 'Invalid proof storage path' using errcode='22023';end if;
 select * into v_existing from public.transaction_proofs where client_operation_id=p_client_operation_id or transaction_id=p_transaction_id order by created_at limit 1;
 if found then return v_existing;end if;
 select * into v_transaction from public.transactions where id=p_transaction_id;
 if not found then raise exception 'Transaction not found' using errcode='P0002';end if;
 if not public.is_admin(v_actor) and (not public.is_active_salesperson(v_actor) or v_transaction.salesperson_id<>v_actor) then raise exception 'Transaction proof access denied' using errcode='42501';end if;
 if v_transaction.status<>'COMPLETED' then raise exception 'Proofs can only be attached to completed transactions' using errcode='P0001';end if;
 if not exists(select 1 from storage.objects where bucket_id='transaction-proofs' and name=p_storage_path) then raise exception 'Uploaded proof object was not found' using errcode='P0002';end if;
 insert into public.transaction_proofs(transaction_id,storage_path,uploaded_by,client_operation_id)
 values(p_transaction_id,p_storage_path,v_actor,p_client_operation_id)
 on conflict(transaction_id) do nothing returning * into v_proof;
 if v_proof.id is null then select * into v_proof from public.transaction_proofs where transaction_id=p_transaction_id;end if;
 return v_proof;
end;$$;
revoke all on function public.finalize_transaction_proof(uuid,text,uuid) from public;
grant execute on function public.finalize_transaction_proof(uuid,text,uuid) to authenticated;

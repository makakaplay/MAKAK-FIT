-- Restore the pre-migration schema only after photos are backed up and removed via Storage.
begin;
do $$
begin
  if exists (select 1 from storage.objects where bucket_id = 'makak-progress-private') then
    raise exception 'Back up photos and empty the bucket via the Storage API first';
  end if;
end
$$;
drop policy if exists makak_progress_photo_delete on storage.objects;
drop policy if exists makak_progress_photo_insert on storage.objects;
drop policy if exists makak_progress_photo_select on storage.objects;
delete from storage.buckets where id = 'makak-progress-private';
commit;

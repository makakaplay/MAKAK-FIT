-- Up. Creates a new private bucket and leaves existing health records untouched.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('makak-progress-private', 'makak-progress-private', false, 8388608,
  array['image/jpeg', 'image/png', 'image/webp']);

create policy makak_progress_photo_select
  on storage.objects for select to authenticated
  using (bucket_id = 'makak-progress-private'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and owner_id = (select auth.uid())::text);

create policy makak_progress_photo_insert
  on storage.objects for insert to authenticated
  with check (bucket_id = 'makak-progress-private'
    and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy makak_progress_photo_delete
  on storage.objects for delete to authenticated
  using (bucket_id = 'makak-progress-private'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and owner_id = (select auth.uid())::text);

commit;

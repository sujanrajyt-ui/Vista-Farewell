-- Browsers and operating systems name the same audio formats differently
-- (Windows: audio/x-m4a, audio/x-wav, audio/wave; recorders: audio/webm;codecs=opus).
-- A strict list rejected valid uploads, so both audio buckets accept any audio type.
update storage.buckets
   set allowed_mime_types = array['audio/*'],
       file_size_limit = 41943040   -- 40 MB: room for a full WAV song
 where id = 'background-music';

update storage.buckets
   set allowed_mime_types = array['audio/*']
 where id = 'whisper-voice';

-- Organizers can list and manage (replace/remove) the uploaded background tracks.
create policy "organizers read background music" on storage.objects for select to authenticated
  using (bucket_id = 'background-music' and public.is_organizer());

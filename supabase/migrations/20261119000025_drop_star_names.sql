-- Names in the stars was taken down (19 Nov): drop its public list of guest names too, so nothing
-- serves names that the site no longer shows.
drop function if exists public.star_names(text);

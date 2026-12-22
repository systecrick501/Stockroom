-- Asset tags are unique regardless of letter case: AT-00101 and at-00101 are the same tag.
-- Stops with a clear error if existing devices already differ only by case, so they can be renamed first.
do $$
declare
  duplicates text;
begin
  select string_agg(tag, ', ' order by tag) into duplicates
  from (select min(asset_tag) as tag from devices group by lower(asset_tag) having count(*) > 1) d;
  if duplicates is not null then
    raise exception 'Rename asset tags that differ only by letter case before this update: %', duplicates;
  end if;
end $$;

create unique index devices_asset_tag_lower_key on devices (lower(asset_tag));

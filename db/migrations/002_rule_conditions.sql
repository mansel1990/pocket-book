alter table pocketbook.rules
  add column amount_min numeric(14, 2),
  add column amount_max numeric(14, 2),
  add column day_min int,
  add column day_max int;

alter table pocketbook.rules
  add constraint rules_day_min check (day_min is null or day_min between 1 and 31),
  add constraint rules_day_max check (day_max is null or day_max between 1 and 31);

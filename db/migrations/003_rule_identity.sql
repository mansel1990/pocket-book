alter table pocketbook.rules
  drop constraint rules_family_id_payee_pattern_key;

create unique index rules_identity
  on pocketbook.rules (family_id, payee_pattern, amount_min, amount_max, day_min, day_max)
  nulls not distinct;

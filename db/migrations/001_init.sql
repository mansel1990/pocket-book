-- Pocketbook lives only in schema pocketbook. The Neon database is shared.

create table pocketbook.users (
  id             uuid primary key default gen_random_uuid(),
  username       text not null,
  password_hash  text not null,
  name           text not null,
  bank_names     text[] not null default '{}',
  upi_handles    text[] not null default '{}',
  created_at     timestamptz not null default now()
);

create unique index users_username on pocketbook.users (lower(username));

create table pocketbook.families (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  invite_code  text not null,
  created_at   timestamptz not null default now()
);

create unique index families_invite_code on pocketbook.families (lower(invite_code));

create table pocketbook.family_members (
  family_id  uuid not null references pocketbook.families(id) on delete cascade,
  user_id    uuid not null references pocketbook.users(id) on delete cascade,
  colour     text not null check (colour in ('member1', 'member2', 'member3')),
  joined_at  timestamptz not null default now(),
  primary key (family_id, user_id)
);

-- One family per person. Every query still filters by family_id.
create unique index family_members_user on pocketbook.family_members (user_id);

create table pocketbook.accounts (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references pocketbook.families(id) on delete cascade,
  user_id    uuid not null references pocketbook.users(id) on delete cascade,
  axio_name  text not null,
  unique (family_id, user_id, axio_name)
);

create table pocketbook.transactions (
  id               uuid primary key default gen_random_uuid(),
  family_id        uuid not null references pocketbook.families(id) on delete cascade,
  user_id          uuid not null references pocketbook.users(id) on delete cascade,
  account_id       uuid references pocketbook.accounts(id) on delete set null,
  occurred_at      timestamptz not null,
  amount           numeric(14, 2) not null,
  dr_cr            text not null check (dr_cr in ('DR', 'CR')),
  payee            text not null,
  payee_norm       text not null,
  category         text not null,
  is_expense       boolean not null,
  axio_category    text not null default '',
  axio_expense     text not null default '',
  source           text not null,
  import_key       text not null,
  edited_by_user   boolean not null default false,
  note             text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create unique index transactions_import_key
  on pocketbook.transactions (family_id, user_id, import_key);

create index transactions_family_when
  on pocketbook.transactions (family_id, occurred_at);

create table pocketbook.rules (
  id             uuid primary key default gen_random_uuid(),
  family_id      uuid not null references pocketbook.families(id) on delete cascade,
  payee_pattern  text not null,
  category       text not null,
  is_expense     boolean not null,
  created_by     uuid references pocketbook.users(id) on delete set null,
  unique (family_id, payee_pattern)
);

create table pocketbook.imports (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references pocketbook.families(id) on delete cascade,
  user_id       uuid not null references pocketbook.users(id) on delete cascade,
  source        text not null,
  file_name     text,
  range_from    date,
  range_to      date,
  rows_read     int not null,
  rows_new      int not null,
  rows_updated  int not null,
  created_at    timestamptz not null default now()
);

create table pocketbook.review_items (
  id              uuid primary key default gen_random_uuid(),
  import_id       uuid not null references pocketbook.imports(id) on delete cascade,
  transaction_id  uuid not null references pocketbook.transactions(id) on delete cascade,
  kind            text not null,
  resolved_at     timestamptz,
  answer          text
);

create index review_items_open
  on pocketbook.review_items (import_id)
  where resolved_at is null;

create table pocketbook.regulars (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references pocketbook.families(id) on delete cascade,
  payee_norm    text not null,
  amount        numeric(14, 2) not null,
  every_months  int not null check (every_months >= 1),
  category      text not null,
  unique (family_id, payee_norm)
);

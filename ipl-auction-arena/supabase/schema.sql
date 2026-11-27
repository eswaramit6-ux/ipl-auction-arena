
-- IPL Auction Arena: run this entire file in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.rooms (
  code text primary key,
  host_name text not null,
  status text not null default 'LOBBY' check (status in ('LOBBY','LIVE','COMPLETED')),
  purse numeric not null default 120,
  base_bid numeric not null default 0.20,
  bid_increment numeric not null default 0.20,
  ends_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references public.rooms(code) on delete cascade,
  display_name text not null,
  role text not null default 'PLAYER' check (role in ('HOST','PLAYER')),
  team_code text,
  created_at timestamptz not null default now()
);
create table if not exists public.team_state (
  room_code text not null references public.rooms(code) on delete cascade,
  team_code text not null,
  purse numeric not null default 120,
  players integer not null default 0,
  primary key(room_code,team_code)
);
create table if not exists public.lots (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references public.rooms(code) on delete cascade,
  lot_number integer not null,
  player_name text not null,
  category text not null default 'Uncapped',
  base_price numeric not null default 0.20,
  current_bid numeric not null default 0,
  highest_bidder_id uuid references public.participants(id),
  highest_bidder_name text,
  status text not null default 'UPCOMING' check(status in ('UPCOMING','LIVE','SOLD','UNSOLD')),
  sold_to_team text,
  created_at timestamptz not null default now(),
  unique(room_code,lot_number)
);

alter table public.rooms enable row level security;
alter table public.participants enable row level security;
alter table public.team_state enable row level security;
alter table public.lots enable row level security;

-- MVP room links are invite-based, not password protected. Public read lets all
-- invitees see the shared auction state. Writes are restricted to inserts/RPCs.
drop policy if exists "public read rooms" on public.rooms;
create policy "public read rooms" on public.rooms for select to anon, authenticated using (true);
drop policy if exists "create rooms" on public.rooms;
create policy "create rooms" on public.rooms for insert to anon, authenticated with check (true);
drop policy if exists "public read participants" on public.participants;
create policy "public read participants" on public.participants for select to anon, authenticated using (true);
drop policy if exists "join room" on public.participants;
create policy "join room" on public.participants for insert to anon, authenticated with check (true);
drop policy if exists "public read team state" on public.team_state;
create policy "public read team state" on public.team_state for select to anon, authenticated using (true);
drop policy if exists "seed team state" on public.team_state;
create policy "seed team state" on public.team_state for insert to anon, authenticated with check (true);
drop policy if exists "public read lots" on public.lots;
create policy "public read lots" on public.lots for select to anon, authenticated using (true);
drop policy if exists "seed lots" on public.lots;
create policy "seed lots" on public.lots for insert to anon, authenticated with check (true);

create or replace function public.choose_team(p_participant_id uuid,p_team_code text)
returns public.participants language plpgsql security definer set search_path=public as $$
declare v_part public.participants;
begin
 select * into v_part from participants where id=p_participant_id for update;
 if not found then raise exception 'Participant not found'; end if;
 if exists(select 1 from participants where room_code=v_part.room_code and team_code=p_team_code and id<>p_participant_id) then
   raise exception 'That franchise has already been taken';
 end if;
 update participants set team_code=p_team_code where id=p_participant_id returning * into v_part;
 return v_part;
end; $$;

create or replace function public.start_auction(p_room_code text,p_host_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_room rooms;
begin
 select * into v_room from rooms where code=p_room_code for update;
 if not found or not exists(select 1 from participants where id=p_host_id and room_code=p_room_code and role='HOST') then raise exception 'Only the host can start'; end if;
 if (select count(*) from participants where room_code=p_room_code and team_code is not null)<2 then raise exception 'At least two managers must choose teams'; end if;
 if exists(select 1 from lots where room_code=p_room_code and status='LIVE') then raise exception 'Auction already running'; end if;
 update lots set status='LIVE' where room_code=p_room_code and lot_number=(select min(lot_number) from lots where room_code=p_room_code and status='UPCOMING');
 update rooms set status='LIVE',ends_at=now()+interval '20 seconds' where code=p_room_code;
end; $$;

create or replace function public.place_bid(p_lot_id uuid,p_participant_id uuid,p_amount numeric)
returns void language plpgsql security definer set search_path=public as $$
declare v_lot lots; v_part participants; v_room rooms; v_team team_state; v_min numeric;
begin
 select * into v_lot from lots where id=p_lot_id for update;
 if not found or v_lot.status<>'LIVE' then raise exception 'This player is not open for bidding'; end if;
 select * into v_part from participants where id=p_participant_id;
 if not found or v_part.room_code<>v_lot.room_code or v_part.team_code is null then raise exception 'Choose a franchise before bidding'; end if;
 select * into v_room from rooms where code=v_lot.room_code;
 select * into v_team from team_state where room_code=v_lot.room_code and team_code=v_part.team_code for update;
 v_min:=case when v_lot.current_bid=0 then v_lot.base_price else v_lot.current_bid+v_room.bid_increment end;
 if p_amount<v_min then raise exception 'Next valid bid is ₹% Cr',v_min; end if;
 if p_amount>v_team.purse then raise exception 'Your franchise does not have enough purse'; end if;
 update lots set current_bid=p_amount,highest_bidder_id=p_participant_id,highest_bidder_name=v_part.display_name where id=p_lot_id;
 update rooms set ends_at=now()+interval '20 seconds' where code=v_lot.room_code;
end; $$;

create or replace function public.close_lot(p_lot_id uuid,p_host_id uuid,p_sold boolean)
returns void language plpgsql security definer set search_path=public as $$
declare v_lot lots; v_part participants; v_room rooms;
begin
 select * into v_lot from lots where id=p_lot_id for update;
 if not exists(select 1 from participants where id=p_host_id and room_code=v_lot.room_code and role='HOST') then raise exception 'Only the host can close a lot'; end if;
 if v_lot.status<>'LIVE' then raise exception 'Lot is not live'; end if;
 if p_sold and v_lot.highest_bidder_id is not null then
   select * into v_part from participants where id=v_lot.highest_bidder_id;
   update lots set status='SOLD',sold_to_team=v_part.team_code where id=p_lot_id;
   update team_state set purse=purse-v_lot.current_bid,players=players+1 where room_code=v_lot.room_code and team_code=v_part.team_code;
 else
   update lots set status='UNSOLD' where id=p_lot_id;
 end if;
 update rooms set ends_at=null where code=v_lot.room_code;
end; $$;

create or replace function public.next_lot(p_room_code text,p_host_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_next uuid;
begin
 if not exists(select 1 from participants where id=p_host_id and room_code=p_room_code and role='HOST') then raise exception 'Only the host can advance the auction'; end if;
 if exists(select 1 from lots where room_code=p_room_code and status='LIVE') then raise exception 'Close the current lot first'; end if;
 select id into v_next from lots where room_code=p_room_code and status='UPCOMING' order by lot_number limit 1;
 if v_next is null then
   update rooms set status='COMPLETED',ends_at=null where code=p_room_code;
 else
   update lots set status='LIVE' where id=v_next;
   update rooms set ends_at=now()+interval '20 seconds' where code=p_room_code;
 end if;
end; $$;

grant select,insert on public.rooms,public.participants,public.team_state,public.lots to anon,authenticated;
grant execute on function public.choose_team(uuid,text),public.start_auction(text,uuid),public.place_bid(uuid,uuid,numeric),public.close_lot(uuid,uuid,boolean),public.next_lot(text,uuid) to anon,authenticated;

-- Enable Realtime for shared room state. If a table is already in the publication,
-- Supabase may report a duplicate; that is harmless.
do $$ begin
 alter publication supabase_realtime add table public.rooms;
exception when duplicate_object then null; when others then null; end $$;
do $$ begin
 alter publication supabase_realtime add table public.participants;
exception when duplicate_object then null; when others then null; end $$;
do $$ begin
 alter publication supabase_realtime add table public.team_state;
exception when duplicate_object then null; when others then null; end $$;
do $$ begin
 alter publication supabase_realtime add table public.lots;
exception when duplicate_object then null; when others then null; end $$;

P="psql -d ${PGDATABASE:-trainly_test} -At"
T=$($P -c "select id from trainers where display_name='Trainer A'")
run() { # $1 user, $2 sql, $3 delay-before, $4 label
  sleep $3; out=$($P 2>&1 <<SQL
set role authenticated; select set_config('request.jwt.claim.sub','$1',false) \g /dev/null
begin; $2; select pg_sleep(1.5) \g /dev/null
commit;
SQL
); echo "[$4] $(echo "$out" | grep -vE '^(SET|BEGIN|COMMIT)$' | tr '\n' ' ')"; }
echo "--- Test 1: two clients auto-book the same slot at the same moment"
$P -c "update trainers set booking_mode='automatic' where id='$T'" >/dev/null
run cccccccc-0000-0000-0000-000000000001 "select request_booking('$T','2027-02-01 10:00 Europe/Prague')" 0 client1 &
run cccccccc-0000-0000-0000-000000000002 "select request_booking('$T','2027-02-01 10:00 Europe/Prague')" 0.3 client2 &
wait
echo "--- Test 2: client requests (manual) while trainer adds a session over the same time"
$P -c "update trainers set booking_mode='manual' where id='$T'" >/dev/null
run cccccccc-0000-0000-0000-000000000001 "select request_booking('$T','2027-02-02 10:00 Europe/Prague')" 0 client1 &
run aaaaaaaa-0000-0000-0000-000000000001 "insert into training_sessions (trainer_id, client_id, starts_at, ends_at) select trainer_id, id, '2027-02-02 10:30 Europe/Prague', '2027-02-02 11:30 Europe/Prague' from clients where full_name='Client Two' returning 'trainer session inserted'" 0.3 trainer &
wait
echo "--- Result rows"
$P -c "select 'sessions on Feb 1: '||count(*) from training_sessions where starts_at::date='2027-02-01'" -c "select 'Feb 2 sessions: '||(select count(*) from training_sessions where starts_at::date='2027-02-02')||', pending requests: '||(select count(*) from booking_requests where requested_starts_at::date='2027-02-02' and status='pending')"

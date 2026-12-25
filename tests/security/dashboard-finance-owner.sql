-- After migration, no real customer data required.
do $test$
declare
  safe jsonb := private.production_board('{
    "current":{"contracts":2,"production":8000,"expected":123},
    "previous":{"contracts":1,"production":400,"margin":123},
    "banks":[{"expected":123}],"sellers":[{"payable":123,"production":8000}],
    "attention":{"bank_late":{"amount":123},"overdue":{"n":2,"amount":123}},
    "series":[{"contracts":2,"production":8000,"margin":123}]
  }');
begin
  if safe::text like '%123%' or safe->'finance_visible' is distinct from 'false'::jsonb
    or safe#>>'{current,production}' is distinct from '8000'
    or safe#>>'{attention,overdue,n}' is distinct from '2'
    or safe#>>'{series,0,contracts}' is distinct from '2'
    or safe#>>'{sellers,0,production}' is distinct from '8000'
  then raise exception 'Unsafe or incomplete operational dashboard'; end if;
end
$test$;

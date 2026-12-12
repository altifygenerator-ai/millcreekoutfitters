import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import fs from 'node:fs';
test('Mill Creek isolated database', async (ctx) => {
  const db = new PGlite({ extensions: { btree_gist } });
  try {
    await db.exec(
      'create role anon; create role authenticated; create role service_role bypassrls; create schema extensions; create schema auth; create table auth.users(id uuid primary key);set search_path=public,extensions;',
    );
    for (let f of fs.readdirSync('supabase/migrations').sort())
      await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
    const [s, e, c, a, v, p, k, h, t] = Array.from({ length: 9 }, () => "'" + crypto.randomUUID() + "'");
    const q = async (sql) => (await db.query(sql)).rows[0];
    await db.exec(`insert into auth.users values(${s}),(${e});insert into mc_staff values(${s},'owner',true),(${e},'employee',true);
insert into mc_customers(id,name,email) values(${c},'Test','test@example.invalid');
insert into mc_resources(id,name,kind,billing,rate_cents) values(${a},'A','cabin','night',10000),(${v},'V','atv','hour',2500);
insert into mc_products(id,sku,name,price_cents,stock) values(${p},'T','Test',500,3)`);
    let items = `'[{"resource_id":"${a.slice(1, -1)}","starts_at":"2090-04-10 15:00-05","ends_at":"2090-04-12 11:00-05"},{"resource_id":"${v.slice(1, -1)}","starts_at":"2090-04-11 09:00-05","ends_at":"2090-04-11 13:00-05"}]'`;
    let hold = `select mc_create_hold(${h},${c},${items},'walk_in',${e}) id`;
    let b = "'" + (await q(hold)).id + "'";
    const balance = async () => (await q(`select mc_booking_balance(${b}) bal`)).bal.balance_cents;
    const stock = async () => (await q('select stock from mc_products')).stock;
    await ctx.test('private tables and routines cannot be called by browser roles', async () => {
      for (const role of ['anon', 'authenticated']) {
        await db.exec('set role ' + role);
        await assert.rejects(q('select * from mc_returns'), /permission denied/);
        await assert.rejects(q(`select mc_booking_balance(${b})`), /permission denied/);
        await db.exec('reset role');
      }
    });
    await db.exec('set role service_role');
    await ctx.test('hold retry, overlap, deposit rollback and confirmation', async () => {
      assert.equal((await q(hold)).id, b.slice(1, -1));
      await assert.rejects(q(hold.replace(h, 'gen_random_uuid()')), /exclusion constraint/);
      await q(`select mc_set_booking_terms(${b},${s},0,15000)`);
      await assert.rejects(q(`select mc_cash_confirm(${b},${e},gen_random_uuid(),1)`), /not ready/);
      assert.equal(await balance(), 30000);
      await q(`select mc_cash_confirm(${b},${e},${t},15000)`);
      assert.equal(await balance(), 15000);
    });
    const sale = `select mc_cash_sale(${e},${k},'[{"product_id":"${p.slice(1, -1)}","quantity":2}]',75,${b}) id`;
    await ctx.test('paid merchandise, retry, inventory and cash refund', async () => {
      const first = await q(sale);
      assert.deepEqual(await q(sale), first);
      await assert.rejects(q(sale.replace(k, 'gen_random_uuid()')), /insufficient/);
      assert.equal(await balance(), 15000);
      const refund = `select mc_record_cash_refund(id,${s},gen_random_uuid(),1075,'return') from mc_payments where sale_id is not null`;
      await assert.rejects(q(refund.replace(s, e)), /permission/);
      await q(refund);
      await assert.rejects(q(refund), /refund not allowed/);
      assert.equal(await stock(), 1);
      const ret = `select mc_return_item(${s},${k},id,1,true,'unused') from mc_sale_items`;
      await assert.rejects(q(ret.replace(s, e)), /permission/);
      await q(ret);
      await q(ret);
      assert.equal(await stock(), 2);
      await assert.rejects(q(ret.replace('true', 'false')), /key conflict/);
      await q(ret.replace(k, 'gen_random_uuid()').replace("true,'unused'", "false,'damaged'"));
      assert.equal(await stock(), 2);
      await assert.rejects(q(ret.replace(k, 'gen_random_uuid()')), /exceeds/);
    });
    await ctx.test('charge to booking once, no fake cash, controlled reversal', async () => {
      const post = sale.replace('mc_cash_sale', 'mc_post_sale').replace(k, h);
      const row = await q(post);
      assert.deepEqual(await q(post), row);
      assert.equal(await balance(), 16075);
      assert.equal(await stock(), 0);
      assert.equal((await q('select count(*)::int n from mc_payments')).n, 2);
      await assert.rejects(q(`select mc_cancel_booking(${b},${s},'test')`), /posted merchandise/);
      await q(`select mc_reverse_post(${s},'${row.id}','correction')`);
      assert.equal(await balance(), 15000);
      assert.equal(await stock(), 0);
    });
    await ctx.test('search, rates and waitlist agree on minimum stay', async () => {
      await db.exec(`update mc_resources set minimum_units=2 where id=${a};
 insert into mc_waitlist(customer_id,kind,quantity,starts_at,ends_at) values(${c},'cabin',1,'2090-05-10 15:00-05','2090-05-11 11:00-05')`);
      const range = "'2090-05-10 15:00-05','2090-05-11 11:00-05'";
      const available = `select available from mc_availability(${range},'cabin')`;
      assert.equal((await q(available)).available, false);
      await assert.rejects(q(`select mc_quote(${a},${range})`), /invalid duration/);
      assert.equal(await q(`select * from mc_waitlist_candidates(${s})`), undefined);
      assert.equal((await q(available.replace('05-11', '05-12'))).available, true);
      await db.exec("update mc_waitlist set ends_at=ends_at+interval '1 day'");
      assert.ok(await q(`select * from mc_waitlist_candidates(${s})`));
    });
    await ctx.test(
      'separate arrivals, missing coverage, driver, waiver, return and settlement',
      async () => {
        const arrive = (id) =>
          q(`select mc_arrive(${b},${e},id) from mc_allocations where resource_id=${id}`);
        await assert.rejects(arrive(a), /outside service/);
        await db.exec("update mc_allocations set starts_at=now()-interval '1 hour'");
        await arrive(a);
        await assert.rejects(arrive(v), /clearance/);
        await db.exec('delete from mc_insurance');
        await assert.rejects(arrive(v), /clearance/);
        await db.exec(
          `insert into mc_insurance(allocation_id,state,external_id,verified_at) select id,'verified','test',now() from mc_allocations where resource_id=${v}`,
        );
        await assert.rejects(arrive(v), /clearance/);
        await db.exec('update mc_insurance set driver_verified_at=now(),waiver_verified_at=now()');
        await arrive(v);
        const close = () => q(`select mc_complete_booking(${b},${e})`);
        await assert.rejects(close(), /balance/);
        await q(`select mc_record_booking_cash(${b},${e},gen_random_uuid(),15000)`);
        await assert.rejects(close(), /unfinished/);
        await db.exec(`update mc_allocations set ends_at=now() where resource_id=${a}`);
        await assert.rejects(close(), /unfinished/);
        await q(`select mc_vehicle_return(${b},${e},id) from mc_allocations where resource_id=${v}`);
        await close();
        assert.equal((await q('select state from mc_bookings')).state, 'completed');
      },
    );
  } finally {
    await db.close();
  }
});

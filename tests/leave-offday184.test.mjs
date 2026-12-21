import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {leaveMinutes124} from '../worker/leave-duration124.mjs';

const shift=(day,n)=>new Date(Date.parse(day+'T00:00Z')+n*86400000).toISOString().slice(0,10);
function calendar(holidays){
 const js=fs.readFileSync(new URL('../dist/enhancements-v72.js',import.meta.url),'utf8'),c={scheduleShift56:shift};
 if(holidays)c.holidayData60=day=>holidays[day];
 vm.runInNewContext(js.slice(js.indexOf('function leaveOnDay72'),js.indexOf('function leaveDialog72')),c);
 return c;
}
const leave={start_at:'2026-12-29T08:30',end_at:'2027-01-04T17:30'};
const days=['2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03','2027-01-04'];

test('18.4v calendar hides leave on national holidays and weekends',()=>{
 const c=calendar({'2027-01-01':{off:true,name:'開國紀念日'},'2027-01-02':{off:true,name:''},'2027-01-03':{off:true,name:''},'2027-01-04':{off:false,name:''}});
 assert.deepEqual(days.filter(d=>c.leaveOnDay72(leave,d)),['2026-12-29','2026-12-30','2026-12-31','2027-01-04']);
});

test('18.4v calendar shows leave on a government make-up workday Saturday',()=>{
 const c=calendar({'2027-01-02':{off:false,name:'補行上班'}});
 assert.equal(c.leaveOnDay72(leave,'2027-01-02'),true);
});

test('18.4v calendar falls back to weekends when the holiday calendar is not loaded',()=>{
 const c=calendar(null);
 assert.deepEqual(days.filter(d=>c.leaveOnDay72(leave,d)),['2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-04']);
});

test('18.4v leave hours count make-up workdays and skip holidays and weekends',()=>{
 assert.equal(leaveMinutes124('2027-01-02T08:30','2027-01-02T17:30',{'2027-01-02':{off:false}}),480);
 assert.equal(leaveMinutes124('2027-01-02T08:30','2027-01-02T17:30',{}),0);
 const off={'2027-01-01':{off:true},'2027-01-02':{off:true},'2027-01-03':{off:true}};
 assert.equal(leaveMinutes124(leave.start_at,leave.end_at,off),4*480);
 assert.equal(leaveMinutes124('2027-01-05T08:30','2027-01-05T17:30',{'2027-01-05':{off:true}}),0);
});

test('18.4v redraws the calendar once the government calendar first loads',()=>{
 const js=fs.readFileSync(new URL('../dist/enhancements-v72.js',import.meta.url),'utf8');
 assert.match(js,/scheduleLoadHolidays60=async function/);
});

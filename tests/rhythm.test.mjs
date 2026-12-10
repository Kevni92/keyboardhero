import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateTempo,pattern,judge,levels} from '../rhythm.mjs';
test('tempo for steady 120 BPM',()=>{const v=estimateTempo(Array.from({length:25},(_,i)=>i*.5));assert.ok(v);assert.ok(Math.abs(v.bpm-120)<=1);});
test('insufficient input',()=>assert.equal(estimateTempo([0,.5,1]),null));
test('difficulty increases density',()=>{const counts=levels.map((l,i)=>Array.from({length:4*l.sub},(_,s)=>pattern(s,i).length).reduce((a,b)=>a+b));assert.ok(counts.every((v,i)=>i===0||v>counts[i-1]));});
test('nearest eligible note and inclusive timing',()=>{const notes=[{lane:'kick',time:1},{lane:'kick',time:1.08},{lane:'snare',time:1.09}];assert.equal(judge(notes,'kick',1.07,.1).note,notes[1]);assert.equal(judge(notes,'hat',1,.15),null);assert.equal(judge(notes,'kick',2,.15),null);notes[1].state='hit';assert.equal(judge(notes,'kick',1.07,.1).note,notes[0]);});

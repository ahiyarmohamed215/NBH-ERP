import test from 'node:test';
import assert from 'node:assert/strict';
import {previewPosProgress} from '../src/utils/posProgressPreview.js';
test('excess monthly returns must be covered before a new bill increases range progress',()=>{
 const progress={monthlyPurchases:0,rangeReturnShortfall:100,nextRange:{goal:500,completedAmount:0},ranges:[],targets:[]};
 assert.equal(previewPosProgress(progress,100).projectedMonthlyPurchases,0);
 assert.equal(previewPosProgress(progress,200).projectedMonthlyPurchases,90);
 assert.equal(previewPosProgress(progress,200).nextRange.remaining,410);
});
test('in-memory POS previews monthly and campaign goals without writing a draft',()=>{
 const progress={monthlyPurchases:100,nextRange:{goal:500,completedAmount:100},ranges:[{goal:0,completedAmount:100},{goal:500,completedAmount:100}],targets:[{milestones:[{goal:1000,completedAmount:800,reward:'Reward'}]}]};
 const preview=previewPosProgress(progress,250);
 assert.equal(preview.currentBillAmount,250);assert.equal(preview.projectedMonthlyPurchases,337.5);
 assert.equal(preview.nextRange.remaining,162.5);assert.equal(preview.nextRange.completedPercent,20);assert.equal(preview.nextRange.billPercent,47.5);
 assert.equal(preview.targets[0].milestones[0].projectedAmount,1037.5,'Campaign previews use the same provisional 5% deduction as their qualifying bills');
 assert.equal(preview.ranges[0].state,'ACHIEVED');assert.equal(preview.targets[0].milestones[0].state,'WITH_BILL');
 assert.equal(preview.targets[0].milestones[0].reward,'Reward');assert.equal(progress.nextRange.projectedAmount,undefined);
 assert.equal(previewPosProgress(progress,0).nextRange.billPercent,0);assert.equal(previewPosProgress(null,1),null);
});

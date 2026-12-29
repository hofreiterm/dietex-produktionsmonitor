import test from "node:test";
import assert from "node:assert/strict";
import {groupWashRows,washItemIds,washGroupMove} from "../src/wash-plan.js";
const a={id:"a",customer_number:"00758",customer_name:"Example",sort_order:10,washTotal:2,openItemIds:["i1","i2"],categories:["Frottee"],info:"Info 1"};
const b={...a,id:"b",sort_order:20,washTotal:1,openItemIds:["i3"],categories:["Frottee","Tischwäsche"],info:"Info 2"};
const c={...a,id:"c",customer_number:"00575",sort_order:30,washTotal:1,openItemIds:["i4"]};
test("Each customer has one card per wash category, preserving all underlying order and item IDs",()=>{
 const groups=groupWashRows([a,b,c,{...a,id:"d",openItemIds:[]}]);
 assert.equal(groups.length,2);assert.deepEqual(groups[0].orderIds,["a","b"]);assert.deepEqual(groups[0].openItemIds,["i1","i2","i3"]);assert.equal(groups[0].washOpen,3);
 assert.deepEqual(groups[0].categories,["Frottee","Tischwäsche"]);assert.equal(groups[0].info,"Info 1 | Info 2");
});
test("Marking a grouped row changes only the displayed, enabled, unwashed articles",()=>{
 const row=groupWashRows([a,b])[0];
 const items=[{id:"i1",order_id:"a",category:"Frottee"},{id:"i2",order_id:"a",category:"Frottee",washed_at:"done"},{id:"i3",order_id:"b",category:"Frottee"},{id:"i4",order_id:"b",category:"Tischwäsche"},{id:"i5",order_id:"a",category:"Frottee"}];
 assert.deepEqual(washItemIds(row,"Frottee",items,i=>i.id!=="i3"),["i1"]);
});
test("Sorting moves all order IDs of both groups without deleting or combining records",()=>{
 const rows=groupWashRows([a,b,c]);
 assert.deepEqual(washGroupMove(rows,rows[0].groupKey,1),[{ids:["c"],sort_order:10},{ids:["a","b"],sort_order:30}]);
 assert.deepEqual(washGroupMove(rows,rows[0].groupKey,-1),[]);
});

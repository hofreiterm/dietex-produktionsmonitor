// Group pending work by customer within a single wash category. Orders and articles
// remain independent records; every open article ID in the group is retained.
export function groupWashRows(rows){
  const groups=new Map();
  for(const row of rows){
    if(!row.openItemIds?.length)continue;
    const number=String(row.customer_number??"").trim();
    const key=number?"customer:"+number:"order:"+row.id;
    let group=groups.get(key);
    if(!group){
      group={...row,groupKey:key,orderIds:[],openItemIds:[],washOpen:0,washTotal:0,categories:[],infos:[]};
      groups.set(key,group);
    }
    if(!group.orderIds.includes(row.id)){group.orderIds.push(row.id);group.washTotal+=row.washTotal||0;}
    group.openItemIds=[...new Set([...group.openItemIds,...row.openItemIds])];
    group.washOpen=group.openItemIds.length;
    group.categories=[...new Set([...group.categories,...(row.categories||[])])];
    if(row.info&&!group.infos.includes(row.info))group.infos.push(row.info);
    group.info=group.infos.join(" | ");
  }
  return [...groups.values()];
}
export function washItemIds(row,category,items,enabled=()=>true){
  const ids=new Set(row.openItemIds||[]),orders=new Set(row.orderIds||[row.id]);
  return [...new Set(items.filter(i=>ids.has(i.id)&&orders.has(i.order_id)&&i.category===category&&!i.washed_at&&enabled(i)).map(i=>i.id))];
}
// Reorder complete groups using their existing rank values. If ties prevent
// a reliable move, normalize the visible category to unique ranks.
export function washGroupMove(rows,key,direction){
  const index=rows.findIndex(r=>r.groupKey===key),other=index+direction;
  if(index<0||other<0||other>=rows.length||Math.abs(direction)!==1)return [];
  const sorted=[...rows];[sorted[index],sorted[other]]=[sorted[other],sorted[index]];
  const ranks=rows.map((r,i)=>Number.isFinite(Number(r.sort_order))&&r.sort_order!=null?Number(r.sort_order):i*10);
  if(ranks.some((r,i)=>i>0&&r<=ranks[i-1]))return sorted.map((r,i)=>({ids:r.orderIds,sort_order:(i+1)*10}));
  return [index,other].map(i=>({ids:sorted[i].orderIds,sort_order:ranks[i]}));
}

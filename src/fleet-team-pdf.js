import {blocks, WEEKDAYS, weekTitle, shiftDate, formatDate, FLEET_EXCEL_COLORS, fleetHeaderFill} from "./fleet-week.js";
import {fleetCellTourIds, formatPlannedStart, isAbsenceOrFree} from "./fleet-planning.js";

// Construct a new export model from the allowlisted master fields. Never render
// the editable cell text, internal colours, notes or driver licence classes.
export function teamPlan(plan, tours, drivers, vehicles) {
  const driverById = new Map(drivers.map(d => [d.id, d]));
  const vehicleById = new Map(vehicles.map(v => [v.id, v]));
  const tourById = new Map(tours.map(t => [t.id, t]));
  return {columns: plan.columns.map(col => ({
    label: driverById.get(col.driver_id)?.display_label || "Fahrer",
    excel_group: col.excel_group,
    excel_column: col.excel_column,
    days: col.days.map(cell => {
      const selected = isAbsenceOrFree(cell.text) ? [] :
        fleetCellTourIds(cell, tours).map(id => tourById.get(id)).filter(Boolean);
      if (!selected.length) return {text: "Nicht eingeteilt", fill: "#FFFFFF"};
      const registrations = [...new Set([cell.vehicle_id, ...(cell.additional_vehicle_ids || [])])]
        .map(id => vehicleById.get(id)?.registration_plate).filter(Boolean);
      const trailer = vehicleById.get(cell.trailer_id)?.registration_plate;
      return {
        text: [
          ...selected.map(t => "Tour " + t.code + (formatPlannedStart(t.planned_start_time) ? " · " + formatPlannedStart(t.planned_start_time) : "")),
          registrations.length ? "Fzg: " + registrations.join(", ") : null,
          trailer ? "Anhänger: " + trailer : null,
        ].filter(Boolean).join("\n"),
        fill: "#FFFFFF"
      };
    }),
  }))};
}

// PDF and mobile sharing use the exact same export function.
export function createTeamPdf(Pdf, week, plan, tours, drivers, vehicles) {
  const safe = teamPlan(plan, tours, drivers, vehicles);
  const pdf = new Pdf({orientation:"landscape",unit:"mm",format:"a4"});
  const margin=10, pageWidth=pdf.internal.pageSize.getWidth(), pageHeight=pdf.internal.pageSize.getHeight();
  const dayWidth=32, colWidth=(pageWidth-2*margin-dayWidth)/4;
  const palette=FLEET_EXCEL_COLORS;
  const fill=hex=>pdf.setFillColor(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
  let y=0;
  function heading(){
    pdf.setTextColor(0,0,0);pdf.setFont("helvetica","bold");pdf.setFontSize(15);
    fill(palette.header);pdf.rect(margin,6,pageWidth-2*margin,10,"F");
    pdf.text("DieTex · Toureneinteilung Team",margin+2,13);
    pdf.setFontSize(10);pdf.text(weekTitle(week),margin,23);
    y=28;
  }
  pdf.setProperties({title:"DieTex Toureneinteilung Team",subject:"Touren und Fahrzeuge",author:"DieTex"});
  heading();
  for(const group of blocks(safe.columns)){
    pdf.setFontSize(9);pdf.setFont("helvetica","bold");
    const header=group.map(col=>pdf.splitTextToSize(col.label,colWidth-4));
    const headHeight=Math.max(11,...header.map(lines=>lines.length*4+4));
    const rows=WEEKDAYS.map((day,index)=>{
      const cells=group.map(col=>pdf.splitTextToSize(col.days[index].text,colWidth-4));
      return {day,cells,height:Math.max(13,...cells.map(lines=>lines.length*4+4))};
    });
    const h=headHeight+rows.reduce((total,row)=>total+row.height,0)+5;
    if(y+h>pageHeight-margin && y>28){pdf.addPage();heading();}
    const blankSlots=Array.from({length:Math.max(0,4-group.length)},(_,i)=>i);
    function drawTableHeader(){
      pdf.setDrawColor(0);pdf.setLineWidth(0.15);fill(palette.header);
      pdf.rect(margin,y,dayWidth,headHeight,"FD");
      pdf.setFontSize(9);pdf.setFont("helvetica","bold");pdf.text("Tag",margin+2,y+5);
      group.forEach((col,i)=>{const x=margin+dayWidth+i*colWidth;fill(fleetHeaderFill(col.label));pdf.rect(x,y,colWidth,headHeight,"FD");pdf.text(header[i],x+colWidth/2,y+5,{align:"center"});});
      fill(palette.normal);blankSlots.forEach(i=>pdf.rect(margin+dayWidth+(group.length+i)*colWidth,y,colWidth,headHeight,"FD"));
      y+=headHeight;
    }
    drawTableHeader();
    for(const [index,row] of rows.entries()){
      if(y+row.height>pageHeight-margin){pdf.addPage();heading();drawTableHeader();}
      fill(palette.weekday);pdf.rect(margin,y,dayWidth,row.height,"FD");
      pdf.setFont("helvetica","bold");pdf.text(row.day,margin+2,y+5);
      pdf.setFontSize(8);pdf.setFont("helvetica","normal");pdf.text(formatDate(shiftDate(week,index)),margin+2,y+9.5);
      pdf.setFontSize(9);pdf.setFont("helvetica","bold");
      group.forEach((col,i)=>{
        const x=margin+dayWidth+i*colWidth;fill(col.days[index].fill);
        pdf.rect(x,y,colWidth,row.height,"FD");pdf.text(row.cells[i],x+colWidth/2,y+5,{align:"center"});
      });
      fill(palette.normal);blankSlots.forEach(i=>pdf.rect(margin+dayWidth+(group.length+i)*colWidth,y,colWidth,row.height,"FD"));
      y+=row.height;
    }
    y+=5;
  }
  for(let page=1;page<=pdf.getNumberOfPages();page++){pdf.setPage(page);pdf.setFontSize(8);pdf.setTextColor(100,116,139);pdf.text("Seite "+page+" / "+pdf.getNumberOfPages(),pageWidth-margin,pageHeight-5,{align:"right"});}
  return pdf;
}

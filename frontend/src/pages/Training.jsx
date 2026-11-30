import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, School, GraduationCap, AlertTriangle, X } from "lucide-react";
import MapView from "../components/MapView";
import { useData, loadCentres } from "../data";
import { Panel, Kpi, StateSelect, SkillSelect, BarList, SeqLegend, InfoBox } from "../components/ui";
import { fmt, SERIES, STATUS, seqColor, SEQ_BLUE } from "../theme";

const typeColor = () => ({ "Govt ITI": SERIES[0], "Private ITI": SERIES[2], Polytechnic: SERIES[1] });

export default function Training() {
  const data = useData();
  const [state, setState] = useState(data.params.state || data.selState || null);
  const [skill, setSkill] = useState(null);
  const [centres, setCentres] = useState(null);
  const [pickD, setPickD] = useState(null);
  const TYPE_COLOR = typeColor();
  useEffect(() => { loadCentres().then(setCentres); }, []);

  const pts = useMemo(() => centres?.filter((c) => (!state || c.state === state) && (!skill || c.skills.includes(skill)))
    .map((c) => ({ ...c, r: c.type === "Polytechnic" ? 3.4 : 2.5 })) ?? [], [centres, state, skill]);
  const seatsPerLakh = useMemo(() => Object.fromEntries(data.states.map((s) => [s.state, (s.seats / Math.max(s.pop2011, 1)) * 1e5])), [data]);
  const maxSPL = Math.max(...Object.values(seatsPerLakh));
  const stateColor = useCallback((s) => seqColor(Math.sqrt((seatsPerLakh[s] || 0) / maxSPL) * 0.85, SEQ_BLUE), [seatsPerLakh, maxSPL]);

  const kpi = useMemo(() => {
    const byType = {};
    pts.forEach((c) => { const o = (byType[c.type] ||= { n: 0, seats: 0 }); o.n++; o.seats += c.seats; });
    const seats = pts.reduce((a, c) => a + c.seats, 0);
    const out = pts.reduce((a, c) => a + c.seats * c.util * 0.75 / (c.type === "Polytechnic" ? 3 : 2), 0);
    return { byType, seats, out, util: pts.length ? pts.reduce((a, c) => a + c.util, 0) / pts.length : 0 };
  }, [pts]);

  // coverage: how much of annual openings does training output cover, for skills that ITIs/polytechnics teach
  // with a skill chosen: that skill's coverage, state by state (or just in the chosen state)
  const coverage = useMemo(() => {
    if (skill) {
      return data.gap.filter((r) => r.skill === skill && (!state || r.state === state) && r.openings > 0)
        .map((r) => ({ label: r.state, value: Math.min(r.availTr / r.openings, 1.5), o: r.openings, t: r.availTr }))
        .sort((a, b) => a.value - b.value).slice(0, 10);
    }
    const rows = data.gap.filter((r) => (!state || r.state === state) && r.cluster !== "CS");
    const agg = {};
    rows.forEach((r) => { const o = (agg[r.skill] ||= { o: 0, t: 0 }); o.o += r.openings; o.t += r.availTr; });
    return Object.entries(agg).filter(([, o]) => o.t > 0 && o.o > 500).map(([s, o]) => ({ label: s, value: Math.min(o.t / o.o, 1.5), o: o.o, t: o.t }))
      .sort((a, b) => a.value - b.value).slice(0, 10);
  }, [data, state, skill]);

  // training deserts: districts with demand but few seats
  // with a skill chosen: demand in that skill's sector, and only centres that teach the skill
  const skCluster = skill ? data.skillBy[skill]?.cluster : null;
  const teaching = useMemo(() => {
    if (!skill || !centres) return null;
    const m = {};
    centres.forEach((c) => { if (c.skills.includes(skill)) { const k = c.state + "|" + c.district; const o = (m[k] ||= { n: 0, seats: 0 }); o.n++; o.seats += c.seats; } });
    return m;
  }, [centres, skill]);
  const deserts = useMemo(() => data.districts.filter((d) => !state || d.state === state)
    .map((d) => {
      const t = teaching?.[d.state + "|" + d.name];
      const jobs = skCluster ? d.byCluster?.[skCluster] || 0 : d.postings12;
      const centresN = teaching ? t?.n || 0 : d.centres, seats = teaching ? t?.seats || 0 : d.seats;
      return { ...d, jobs, centresN, dpl: (jobs / d.pop) * 1e5, spl: (seats / d.pop) * 1e5 };
    })
    .filter((d) => d.jobs >= (skCluster ? 5 : 15))
    .map((d) => ({ ...d, score: d.dpl / (d.spl + 5) })).sort((a, b) => b.score - a.score).slice(0, 8), [data, state, skCluster, teaching]);

  return (
    <div className="p-4 space-y-4">
      <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4">
        <div className="panel relative overflow-hidden h-[600px]">
          <MapView geoStates={data.geo_states} geoDistricts={data.geo_districts} stateColor={stateColor} selected={state} onSelect={setState} mode={data.mode}
            points={pts} pointColor={(p) => typeColor()[p.type]} label="Map of training centres" padTop={80}
            tooltip={(k, p) => k === "state" && <div><b>{p.state}</b><div className="num text-muted">{(seatsPerLakh[p.state] || 0).toFixed(0)} training seats per lakh people</div></div>}
            pointTooltip={(p) => <div><b>{p.name}</b><div className="text-muted">{p.type} · {p.seats} seats</div><div className="text-[12px] text-ink2 mt-1">{p.skills}</div></div>} />
          {state && <button onClick={() => setState(null)} className="absolute top-3 right-3 glass px-3 py-2 text-[14px] font-medium flex items-center gap-1.5 hover:border-accent"><X size={15} />Back to India</button>}
          <div className="absolute top-3 left-3 glass p-3 flex gap-2 items-center">
            <StateSelect value={state} onChange={setState} />
            <SkillSelect value={skill} onChange={setSkill} allLabel="Any skill" />
          </div>
          <div className="absolute bottom-3 left-3 glass p-3 w-[280px] space-y-2">
            <SeqLegend title="Training seats per person" ramp={SEQ_BLUE.slice(0, 5)} lo="fewer" hi="more" />
            <div className="flex gap-3 text-[12px] text-ink2">{Object.entries(TYPE_COLOR).map(([k, c]) => <span key={k} className="flex items-center gap-1"><span className="w-2 h-2 rounded-full" style={{ background: c }} />{k}</span>)}</div>
          </div>
        </div>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Kpi icon={Building2} label="Training centres" value={fmt.int(pts.length)} sub={state || "All India"} />
            <Kpi icon={School} label="Seats" value={fmt.compact(kpi.seats)} sub={`${Math.round(kpi.util * 100)}% filled`} />
            <div className="col-span-2"><Kpi icon={GraduationCap} label="People who finish training each year" value={fmt.compact(kpi.out)} /></div>
          </div>
          <Panel eyebrow={state || "All India"} title={skill ? `Training for ${skill}${state ? "" : ", by state"}` : "Skills with too little training"}
            info={<>{skill ? `How many of the year's ${skill} jobs local ITIs and polytechnics can fill.` : "For each skill: how many of the year's jobs local ITIs and polytechnics can fill."} 20% means trainees cover only 1 in 5 jobs. Red bars are under 10%.</>}>
            {coverage.length === 0 && <div className="text-[13.5px] text-muted">No jobs recorded for this choice.</div>}
            <BarList rows={coverage} max={1} valueFmt={(v) => `${Math.round(v * 100)}%`} colorFn={(r) => (r.value < 0.1 ? STATUS.critical : r.value < 0.3 ? STATUS.serious : SERIES[2])} />
          </Panel>
        </div>
      </div>
      <Panel eyebrow={[state, skill].filter(Boolean).join(" · ") || "All India"} title={<span className="flex items-center gap-1.5"><AlertTriangle size={16} className="text-warn" />Places that need more training centres{skill ? ` for ${skill}` : ""}</span>}
        info={<>Districts with many job posts but few training seats for the number of people who live there. Click a row for details.</>}>
        {pickD && (() => { const d = deserts.find((x) => x.code === pickD); return d && (
          <InfoBox onClose={() => setPickD(null)}>
            <b className="text-ink">{d.name}, {d.state}</b> had <b className="num">{fmt.int(d.jobs)}</b> {skCluster ? `${data.clusters[skCluster]} ` : ""}job posts last year but has only <b className="num">{d.centresN}</b> training centres{skill ? ` teaching ${skill}` : ""}
            (<b className="num">{d.spl.toFixed(0)}</b> seats per lakh people). Most jobs are in {Object.entries(d.byCluster || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => data.clusters[c]).join(", ")}.
          </InfoBox>); })()}
        <table className="data">
          <thead><tr><th>District</th><th>State</th><th className="!text-right">{skCluster ? `${data.clusters[skCluster]} job posts (1 yr)` : "Job posts (1 yr)"}</th><th className="!text-right">{skill ? "Centres teaching it" : "Training centres"}</th><th className="!text-right">Seats per lakh people</th></tr></thead>
          <tbody>{deserts.map((d) => (
            <tr key={d.code} onClick={() => setPickD(d.code)} className={`cursor-pointer ${pickD === d.code ? "bg-panel2" : ""}`}>
              <td className="font-medium"><button className="text-left hover:text-cyan" onClick={() => setPickD(d.code)}>{d.name}</button></td><td className="text-ink2">{d.state}</td><td className="num text-right">{fmt.int(d.jobs)}</td>
              <td className="num text-right">{d.centresN}</td><td className="num text-right text-short font-semibold">{d.spl.toFixed(0)}</td></tr>
          ))}</tbody>
        </table>
      </Panel>
    </div>
  );
}

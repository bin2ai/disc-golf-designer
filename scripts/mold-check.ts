import { MOLDS, MINI, flightEst } from '../src/core/molds';
import { buildProfile, overhangReport, revolvedVolume, signedArea } from '../src/core/profile';
for (const m of [...MOLDS, MINI]) {
  const g = buildProfile(m.params, 0.6);
  const oh = overhangReport(g.solid, 0.2);
  const v = revolvedVolume(g.solid);
  console.log(`${m.name.padEnd(22)} oh ${oh.worstDeg.toFixed(0).padStart(2)}° at r=${oh.worstAt?.[0].toFixed(1)} z'=${oh.worstAt?.[1].toFixed(1)} top r ${g.topRadius.toFixed(1)} chg ${g.shoulderChange.toFixed(1)}mm solid ${(v/1000).toFixed(0)}cm3 area+ ${signedArea(g.solid)>0} est ${flightEst(m.params).map(x=>x.toFixed(1)).join('/')} pub ${m.flight.join('/')}`);
}

// Add just before </body>, after your main <script>:  <script src="portal-fixes.js"></script>
(() => {
const $ = id => document.getElementById(id);
const num = id => parseFloat($(id).value);
const card = (html, bad) => `<div class="result-card ${bad ? 'status-danger' : ''}">${html}</div>`;

// CSS: the global .active and duplicate .step-number rules were leaking
document.head.insertAdjacentHTML('beforeend', `<style>
.tab-content.active,.wizard-step.active,.step.active{background:transparent}
.step-indicator .step-number{margin:0 auto 5px}
.step-indicator .step:not(.active):not(.completed) .step-number{background:#e0e0e0;color:#666}
body.dark-mode :is(.chart-container,.material-card,.settings-group,.gear-drawing-container,.tabs){background:#2d2d2d;color:#e0e0e0}
body.dark-mode .dimension-card{background:#3a3a3a}</style>`);

// ---- Balancing ----
const field = (id, label) => `<div class="input-group"><label>${label}</label><input id="${id}" type="number" step="any"></div>`;
$('threeTrialInputs').innerHTML =
  '<p>Use the same sensor, direction and speed for all four runs. Remove the trial mass between runs.</p>' +
  field('trialMass','Trial mass (kg)') + field('v0','Original amplitude, no trial mass (mm/s)') +
  field('r0','Amplitude, mass at 0° (mm/s)') + field('r120','Amplitude, mass at 120° (mm/s)') +
  field('r240','Amplitude, mass at 240° (mm/s)');

// Four-run method: vector solution instead of "add mass where vibration is highest"
window.solveFourRun = (mt, A0, runs) => {
  if (A0 === 0) return { mass: 0, angle: 0 };
  const T2 = runs.reduce((s,a) => s + a*a, 0) / 3 - A0*A0;
  if (T2 <= 0) return null;
  let x = 0, y = 0;
  runs.forEach((a,i) => { x += a*a*Math.cos(i*2*Math.PI/3); y += a*a*Math.sin(i*2*Math.PI/3); });
  if (Math.hypot(x,y) < 1e-9) return null;
  return { mass: mt*A0/Math.sqrt(T2), angle: (Math.atan2(y,x)*180/Math.PI + 540) % 360 };
};
// Single-plane phase method; trial mass removed before fitting the correction
window.solvePhase = (A1, t1, A2, t2, mt, pt) => {
  if (A1 === 0) return { mass: 0, angle: 0 };
  const r = Math.PI/180;
  const dx = A2*Math.cos(t2*r) - A1*Math.cos(t1*r), dy = A2*Math.sin(t2*r) - A1*Math.sin(t1*r);
  const d = Math.hypot(dx,dy);
  if (d < 1e-9) return null;
  return { mass: mt*A1/d, angle: ((pt + t1 + 180 - Math.atan2(dy,dx)/r) % 360 + 360) % 360 };
};

window.runCalculation = () => {
  const three = currentBalancingMethod === '3trial';
  const ids = three ? ['trialMass','v0','r0','r120','r240'] : ['mt','A1','theta1','A2','theta2','phit'];
  const v = ids.map(num);
  const ok = v.every((n,i) => Number.isFinite(n) &&
    (['theta1','theta2','phit'].includes(ids[i]) ||
      (['trialMass','mt'].includes(ids[i]) ? n > 0 : n >= 0)));
  const s = ok && (three ? solveFourRun(v[0], v[1], v.slice(2))
                         : solvePhase(v[1], v[2], v[3], v[4], v[0], v[5]));
  if (!s) {
    currentResults = {};
    $('results').innerHTML = card('<p>Check the inputs. All fields are needed, and the trial mass must change the reading consistently.</p>', true);
    return;
  }
  currentResults = { correctionMass: s.mass.toFixed(4), correctionAngle: s.angle.toFixed(1),
    expectedResidual: 'n/a', vibrations: three ? v.slice(2) : undefined,
    method: currentBalancingMethod, timestamp: new Date().toISOString() };
  $('results').innerHTML = card(`<h4>Correction</h4><p>${currentResults.correctionMass} kg at ${currentResults.correctionAngle}°, same radius as the trial mass.</p><p>Fit it, then do a check run to measure the residual.</p>`);
  if (three && charts.vibration) {
    charts.vibration.data.datasets[0].data = v.slice(2);
    charts.vibration.update();
    $('vibrationChartMessage').hidden = true;
  }
};
window.loadPreset = () => {
  const p = currentBalancingMethod === '3trial' ? {trialMass:0.5,v0:3,r0:4.2,r120:2.9,r240:2.1}
    : {mt:0.5,A1:2.5,theta1:45,A2:3.2,theta2:120,phit:0};
  for (const k in p) $(k).value = p[k];
};

// ---- Gear (preliminary spur sizing, Lewis bending only) ----
window.calculateGear = () => {
  const P = num('gearPower'), n1 = num('inputSpeed'), n2 = num('outputSpeed'), K = num('gearServiceFactor');
  if (![P,n1,n2,K].every(n => Number.isFinite(n) && n > 0) || n1 < n2) return showNotification('Enter finite positive values, with input speed ≥ output speed', 'error');
  const allow = {castIron:55, carbonSteel:120, alloySteel:180, stainlessSteel:100}; // assumed MPa
  const s = Math.min(allow[$('pinionMaterial').value], allow[$('gearMaterial').value]);
  const z1 = 20, z2 = Math.round(z1*n1/n2), Y = 0.32, T1 = 9550*P/n1;
  if (!Number.isFinite(s) || !Number.isFinite(z2) || z2 > 500 || !Number.isFinite(T1)) {
    return showNotification('Material or gear ratio is outside the supported design range', 'error');
  }
  const need = Math.cbrt(2*T1*1000*K / (z1*10*Y*s)); // face width = 10 × module
  if (!Number.isFinite(need) || need <= 0) return showNotification('Unable to size this gear from the supplied values', 'error');
  const m = [1,1.25,1.5,2,2.5,3,4,5,6,8,10,12,16,20,25].find(x => x >= need);
  if (!m) return showNotification('Load is beyond this simple sizing range', 'error');
  const stress = 2*T1*1000*K / (z1*m*10*m*m*Y);
  const margin = s/stress;
  if (!Number.isFinite(stress) || stress <= 0 || !Number.isFinite(margin)) return showNotification('Unable to verify gear bending stress from the supplied values', 'error');
  currentGearResults = { gearRatio:(z2/z1).toFixed(2), inputTorque:T1.toFixed(2), outputTorque:(T1*z2/z1*0.95).toFixed(2),
    module:m, pinionTeeth:z1, gearTeeth:z2, pinionPitchDiameter:(m*z1).toFixed(2), gearPitchDiameter:(m*z2).toFixed(2),
    centerDistance:(m*(z1+z2)/2).toFixed(2), power:P, inputSpeed:n1, outputSpeed:n1*z1/z2 };
  const g = currentGearResults;
  $('gearResults').innerHTML = card(`<p>Module ${m} mm, teeth ${z1}/${z2}, face width ${10*m} mm</p><p>Actual ratio ${g.gearRatio}, output ${g.outputSpeed.toFixed(1)} RPM</p><p>Centre distance ${g.centerDistance} mm</p>`);
  $('gearStressAnalysis').innerHTML = card(`<p>Bending stress ${stress.toFixed(1)} MPa, allowable ${s} MPa (assumed), margin ${margin.toFixed(2)}</p><p>Contact stress and heat treatment are not analysed. Verify to AGMA or ISO 6336.</p>`);
  for (const [p,d,z,t] of [['pinion',g.pinionPitchDiameter,z1,g.inputTorque],['gear',g.gearPitchDiameter,z2,g.outputTorque]]) {
    $(p+'PitchDiameterDisplay').textContent = d; $(p+'TeethDisplay').textContent = z;
    $(p+'ModuleDisplay').textContent = m; $(p+'TorqueDisplay').textContent = t;
  }
  drawGears();
};

// ---- Conveyor ----
$('frictionCoeff').closest('.input-group').insertAdjacentHTML('afterend', field('pulleyDia','Drive pulley diameter (mm)'));
window.calculateConveyor = () => {
  const [L,a,v,rho,Q,rpm,eff,K,f,D] = ['conveyorLength','inclinationAngle','beltSpeed','materialDensity','throughput','motorRPM','efficiency','serviceFactor','frictionCoeff','pulleyDia'].map(num);
  if (![L,v,rho,Q,rpm,K,D].every(n => Number.isFinite(n) && n > 0) || !Number.isFinite(a) ||
      a < -90 || a > 90 || !Number.isFinite(eff) || eff <= 0 || eff > 100 ||
      !Number.isFinite(f) || f < 0) {
    return showNotification('Enter positive values, efficiency > 0 to 100%, friction ≥ 0, and inclination from −90° to 90°.', 'error');
  }
  const F = Q/3.6*L/v * 9.81 * (Math.sin(a*Math.PI/180) + f*Math.cos(a*Math.PI/180)); // N, load only
  const loadPower = F*v/1000;
  const motorPower = Math.max(loadPower, 0)*K/(eff/100);
  const brakingPower = Math.max(-loadPower, 0)*K;
  const pulleyRPM = 60*v/(Math.PI*D/1000);
  const reduction = rpm/pulleyRPM;
  const requiredArea = Q/3.6/v/rho;
  if (![F,loadPower,motorPower,brakingPower,pulleyRPM,reduction,requiredArea].every(Number.isFinite)) {
    return showNotification('Calculated conveyor values are outside the supported numeric range', 'error');
  }
  $('conveyorResults').innerHTML = card(`<p>Material cross-section needed: ${requiredArea.toFixed(4)} m²</p><p>Net load tension ${F.toFixed(0)} N, power at pulley ${loadPower.toFixed(2)} kW</p><p>Drive motor size: ${motorPower.toFixed(2)} kW</p><p>Estimated braking demand at pulley: ${brakingPower.toFixed(2)} kW</p><p>Pulley ${pulleyRPM.toFixed(1)} RPM, reduction ${reduction.toFixed(1)}:1</p><p>Excludes belt and idler drag. Preliminary estimate only; check to ISO 5048 or CEMA.</p>`);
};

// ---- Honest messages for features that did nothing or showed made-up data ----
window.saveConveyorToHistory = () => showNotification('Conveyor saving is not built yet', 'warning');
window.saveNewMaterial = e => { e.preventDefault(); showNotification('Adding materials is not built yet', 'warning'); closeModal(); };
const oldUpdate = window.updateVibrationCharts;
window.updateVibrationCharts = () => { oldUpdate(); $('healthStatus').textContent = 'Not assessed (simulated data)'; };
document.querySelector('#vibrationTool .section-title').append(' (simulated demo)');

// ---- Quick actions no longer pop open the floating menu ----
window.quickCalculation = type => {
  switchTab(type, document.querySelector(`.tab[onclick="switchTab('${type}', this)"]`));
  document.querySelectorAll('.quick-btn').forEach(b => b.classList.add('hidden'));
};
})();

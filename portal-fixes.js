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
body.dark-mode .dimension-card{background:#3a3a3a}
.balancing-step-list{padding-left:1.5rem;line-height:1.7}
.balancing-step-list li{margin:.35rem 0}
.balancing-visualization{overflow-x:auto}
.balancing-visualization svg{display:block;width:100%;max-width:760px;height:auto;margin:0 auto}
.balancing-visualization .axis{stroke:#8793a1;stroke-width:1}
.balancing-visualization .bar{fill:#2d72d9}
.balancing-visualization .baseline{stroke:#e07a22;stroke-width:2;stroke-dasharray:5 4}
.balancing-visualization .wheel{fill:none;stroke:#8793a1;stroke-width:1.5}
.balancing-visualization .angle-marker{fill:#2d72d9}
.balancing-visualization .correction-vector{stroke:#db3e36;stroke-width:3}
.balancing-visualization text{fill:currentColor;font:13px sans-serif}
body.dark-mode .balancing-visualization .axis,body.dark-mode .balancing-visualization .wheel{stroke:#b7c2d0}
.conveyor-step-list{padding-left:1.5rem;line-height:1.7}
.conveyor-step-list li{margin:.35rem 0}
.conveyor-visualization{overflow-x:auto}
.conveyor-visualization svg{display:block;width:100%;max-width:760px;height:auto;margin:0 auto}
.conveyor-visualization text{fill:currentColor;font:13px sans-serif}
.conveyor-visualization .belt{stroke:#2d72d9;stroke-width:7;stroke-linecap:round}
.conveyor-visualization .ground{stroke:#8793a1;stroke-width:1.5}
.conveyor-visualization .support{stroke:#8793a1;stroke-width:2}
.conveyor-visualization .pulley{fill:#fff;stroke:#2d72d9;stroke-width:4}
.conveyor-visualization .material{fill:#d99a32}
.conveyor-visualization .motor-bar{fill:#2d72d9}
.conveyor-visualization .brake-bar{fill:#e07a22}
.conveyor-visualization .power-axis{stroke:#8793a1;stroke-width:1}
.conveyor-visualization .force-bar{fill:#e07a22}
.conveyor-visualization .tension-bar{fill:#2d72d9}
.conveyor-visualization .power-bar{fill:#805ad5}
.conveyor-mode-toggle{display:inline-flex;flex-wrap:wrap;gap:4px;margin:0 0 18px;padding:4px;background:#eef2f7;border-radius:10px}
.conveyor-mode-toggle .btn{margin:0;border-radius:7px;padding:8px 14px}
.conveyor-mode-toggle .btn:focus-visible{outline:3px solid #4c8bf5;outline-offset:2px}
.conveyor-iso-inputs{margin-top:18px}
.conveyor-iso-inputs small{display:block;margin-top:4px;color:#687385}
.conveyor-warning-badges{display:flex;flex-wrap:wrap;gap:8px}
.conveyor-warning-badge{display:inline-block;padding:6px 10px;border:1px solid #e3a52d;border-radius:999px;background:#fff4d6;color:#714d00;font-size:.9rem}
body.dark-mode .conveyor-mode-toggle{background:#333b48}
body.dark-mode .conveyor-iso-inputs small{color:#b7c2d0}
body.dark-mode .conveyor-warning-badge{background:#493a19;color:#ffe2a0;border-color:#b78524}
body.dark-mode .conveyor-visualization .ground,body.dark-mode .conveyor-visualization .support,body.dark-mode .conveyor-visualization .power-axis{stroke:#b7c2d0}</style>`);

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

const renderCalculationSteps = (three, values, result) => {
  const fmt = value => Number(value).toFixed(3);
  let steps;
  if (three) {
    const [trialMass, baseline, ...runs] = values;
    const meanSquare = runs.reduce((sum, amplitude) => sum + amplitude ** 2, 0) / 3;
    const trialEffectSquared = meanSquare - baseline ** 2;
    const x = runs.reduce((sum, amplitude, i) => sum + amplitude ** 2 * Math.cos(i * 2 * Math.PI / 3), 0);
    const y = runs.reduce((sum, amplitude, i) => sum + amplitude ** 2 * Math.sin(i * 2 * Math.PI / 3), 0);
    steps = `
      <li>Baseline vibration: <b>${fmt(baseline)} mm/s</b>; trial mass: <b>${fmt(trialMass)} kg</b>.</li>
      <li>Mean squared trial reading: (${runs.map(amplitude => `${fmt(amplitude)}²`).join(' + ')}) / 3 = <b>${fmt(meanSquare)} (mm/s)²</b>.</li>
      <li>Trial-mass vibration contribution: √(${fmt(meanSquare)} − ${fmt(baseline)}²) = <b>${fmt(Math.sqrt(trialEffectSquared))} mm/s</b>.</li>
      <li>Correction mass: ${fmt(trialMass)} × ${fmt(baseline)} / ${fmt(Math.sqrt(trialEffectSquared))} = <b>${result.correctionMass} kg</b>.</li>
      <li>Combining the 0°, 120°, and 240° readings gives correction angle <b>${result.correctionAngle}°</b> (x = ${fmt(x)}, y = ${fmt(y)}).</li>`;
  } else {
    const [trialMass, before, beforeAngle, after, afterAngle, trialAngle] = values;
    const radians = Math.PI / 180;
    const dx = after * Math.cos(afterAngle * radians) - before * Math.cos(beforeAngle * radians);
    const dy = after * Math.sin(afterAngle * radians) - before * Math.sin(beforeAngle * radians);
    const responseChange = Math.hypot(dx, dy);
    steps = `
      <li>Before trial mass: <b>${fmt(before)} mm/s at ${fmt(beforeAngle)}°</b>.</li>
      <li>After trial mass: <b>${fmt(after)} mm/s at ${fmt(afterAngle)}°</b>; trial mass: <b>${fmt(trialMass)} kg at ${fmt(trialAngle)}°</b>.</li>
      <li>Trial response change: √(${fmt(dx)}² + ${fmt(dy)}²) = <b>${fmt(responseChange)} mm/s</b>.</li>
      <li>Correction mass: ${fmt(trialMass)} × ${fmt(before)} / ${fmt(responseChange)} = <b>${result.correctionMass} kg</b>.</li>
      <li>Applying the measured phase change gives correction angle <b>${result.correctionAngle}°</b>.</li>`;
  }
  $('calculationSteps').innerHTML = `<ol class="balancing-step-list">${steps}</ol>`;
};

const renderBalancingVisualization = (three, values, result) => {
  const labels = three ? ['0° trial', '120° trial', '240° trial'] : ['Before trial', 'After trial'];
  const amplitudes = three ? values.slice(2) : [values[1], values[3]];
  const baseline = three ? values[1] : null;
  const scaleMax = Math.max(...amplitudes, baseline || 0, 1) * 1.15;
  const plotX = 132;
  const plotWidth = 340;
  const bars = amplitudes.map((amplitude, i) => {
    const y = 72 + i * 54;
    const width = plotWidth * amplitude / scaleMax;
    return `<text x="8" y="${y + 17}">${labels[i]}</text><rect class="bar" x="${plotX}" y="${y}" width="${width}" height="26" rx="4"></rect><text x="${plotX + width + 8}" y="${y + 18}">${Number(amplitude).toFixed(2)} mm/s</text>`;
  }).join('');
  const baselineLine = baseline === null ? '' : `<line class="baseline" x1="${plotX + plotWidth * baseline / scaleMax}" y1="55" x2="${plotX + plotWidth * baseline / scaleMax}" y2="238"></line><text x="${plotX + plotWidth * baseline / scaleMax + 5}" y="252">Baseline ${Number(baseline).toFixed(2)} mm/s</text>`;
  const cx = 630;
  const cy = 156;
  const radius = 75;
  const correctionRadians = Number(result.correctionAngle) * Math.PI / 180;
  const tipX = cx + radius * Math.cos(correctionRadians);
  const tipY = cy - radius * Math.sin(correctionRadians);
  const marks = [0, 120, 240].map(angle => {
    const radians = angle * Math.PI / 180;
    const x = cx + radius * Math.cos(radians);
    const y = cy - radius * Math.sin(radians);
    return `<circle class="angle-marker" cx="${x}" cy="${y}" r="4"></circle><text x="${cx + (radius + 15) * Math.cos(radians) - 12}" y="${cy - (radius + 15) * Math.sin(radians) + 4}">${angle}°</text>`;
  }).join('');
  $('visualization').innerHTML = `
    <div class="balancing-visualization">
      <svg viewBox="0 0 760 285" role="img" aria-label="Trial vibration readings and correction mass position">
        <title>Balancing readings and correction position</title>
        <desc>Bar lengths compare measured vibration amplitudes. The red radial arrow points to the calculated correction angle.</desc>
        <defs><marker id="correction-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#db3e36"></path></marker></defs>
        <text x="${plotX}" y="34">Measured vibration amplitudes</text>
        <line class="axis" x1="${plotX}" y1="55" x2="${plotX}" y2="238"></line>
        ${bars}${baselineLine}
        <text x="${cx}" y="34" text-anchor="middle">Correction position</text>
        <circle class="wheel" cx="${cx}" cy="${cy}" r="${radius}"></circle>
        <line class="axis" x1="${cx - radius - 8}" y1="${cy}" x2="${cx + radius + 8}" y2="${cy}"></line>
        <line class="axis" x1="${cx}" y1="${cy - radius - 8}" x2="${cx}" y2="${cy + radius + 8}"></line>
        ${marks}
        <line class="correction-vector" x1="${cx}" y1="${cy}" x2="${tipX}" y2="${tipY}" marker-end="url(#correction-arrow)"></line>
        <circle cx="${cx}" cy="${cy}" r="4" fill="currentColor"></circle>
        <text x="${cx}" y="265" text-anchor="middle">${result.correctionMass} kg at ${result.correctionAngle}°</text>
      </svg>
    </div>`;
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
    $('calculationSteps').innerHTML = '';
    $('visualization').innerHTML = '';
    return;
  }
  currentResults = { correctionMass: s.mass.toFixed(4), correctionAngle: s.angle.toFixed(1),
    expectedResidual: 'n/a', vibrations: three ? v.slice(2) : undefined,
    method: currentBalancingMethod, timestamp: new Date().toISOString() };
  $('results').innerHTML = card(`<h4>Correction</h4><p>${currentResults.correctionMass} kg at ${currentResults.correctionAngle}°, same radius as the trial mass.</p><p>Fit it, then do a check run to measure the residual.</p>`);
  renderCalculationSteps(three, v, currentResults);
  renderBalancingVisualization(three, v, currentResults);
  if (three && charts.vibration) {
    charts.vibration.data.datasets[0].data = v.slice(2);
    charts.vibration.update();
    $('vibrationChartMessage').hidden = true;
  }
};
const originalResetInputs = window.resetInputs;
window.resetInputs = () => {
  originalResetInputs();
  $('calculationSteps').innerHTML = '';
  $('visualization').innerHTML = '';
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
let conveyorMode = 'basic';
let currentConveyorRecord = null;
const fmtConveyor = (value, digits = 2) => Number(value).toFixed(digits);
const conveyorCard = (title, rows) => `<section class="result-card"><h4>${title}</h4>${rows.map(([label, value]) => `<p><b>${label}:</b> ${value}</p>`).join('')}</section>`;
const showConveyorError = message => {
  $('conveyorResults').innerHTML = card(`<p>${message}</p>`, true);
  $('conveyorCalculationSteps').innerHTML = '';
  $('conveyorVisualization').innerHTML = '';
  currentConveyorRecord = null;
};
const commonConveyorInputs = () => ({
  length: num('conveyorLength'),
  angle: num('inclinationAngle'),
  speed: num('beltSpeed'),
  density: num('materialDensity'),
  throughput: num('throughput'),
  motorRPM: num('motorRPM'),
  efficiency: num('efficiency'),
  serviceFactor: num('serviceFactor'),
  friction: num('frictionCoeff'),
  pulleyDiameter: num('pulleyDia')
});
const isoConveyorInputs = () => ({
  beltWidth: num('isoBeltWidth'),
  troughAngle: num('isoTroughAngle'),
  surchargeAngle: num('isoSurchargeAngle'),
  beltMass: num('isoBeltMass'),
  carryMass: num('isoCarryMass'),
  carrySpacing: num('isoCarrySpacing'),
  returnMass: num('isoReturnMass'),
  returnSpacing: num('isoReturnSpacing'),
  idlerFriction: num('isoIdlerFriction'),
  wrapAngle: num('isoWrapAngle'),
  pulleyFriction: num('isoPulleyFriction'),
  cleaners: num('isoCleaners'),
  skirtLength: num('isoSkirtLength'),
  maxSag: num('isoMaxSag'),
  beltSafetyFactor: num('isoBeltSafetyFactor')
});
window.setConveyorMode = mode => {
  if (mode !== 'basic' && mode !== 'advanced') return;
  conveyorMode = mode;
  $('conveyorIsoInputs').hidden = mode !== 'advanced';
  $('conveyorBasicMode').className = `btn ${mode === 'basic' ? 'btn-primary' : 'btn-secondary'}`;
  $('conveyorAdvancedMode').className = `btn ${mode === 'advanced' ? 'btn-primary' : 'btn-secondary'}`;
  $('conveyorBasicMode').setAttribute('aria-pressed', String(mode === 'basic'));
  $('conveyorAdvancedMode').setAttribute('aria-pressed', String(mode === 'advanced'));
  $('conveyorResults').innerHTML = '';
  $('conveyorCalculationSteps').innerHTML = '<p>Run a calculation to see the formulas and intermediate values.</p>';
  $('conveyorVisualization').innerHTML = '<p>Run a calculation to visualize the conveyor profile and drive requirements.</p>';
  currentConveyorRecord = null;
};
window.suggestConveyorBeltMass = () => {
  $('isoBeltMass').value = (num('isoBeltWidth') * 12 / 800).toFixed(1);
};

const renderConveyorCalculationSteps = values => {
  const fmt = (value, digits = 3) => Number(value).toFixed(digits);
  const angleRad = values.angle * Math.PI / 180;
  const sine = Math.sin(angleRad);
  const cosine = Math.cos(angleRad);
  $('conveyorCalculationSteps').innerHTML = `
    <ol class="conveyor-step-list">
      <li>Convert throughput: ${fmt(values.throughput)} t/h ÷ 3.6 = <b>${fmt(values.massFlow)} kg/s</b>.</li>
      <li>Material carried on the conveyor: ${fmt(values.massFlow)} × ${fmt(values.length)} ÷ ${fmt(values.speed)} = <b>${fmt(values.materialLoad)} kg</b>.</li>
      <li>Grade and friction factor: sin(${fmt(values.angle, 1)}°) + ${fmt(values.friction)} × cos(${fmt(values.angle, 1)}°) = ${fmt(sine)} + ${fmt(values.friction)} × ${fmt(cosine)} = <b>${fmt(values.gradeFactor)}</b>.</li>
      <li>Net load force: ${fmt(values.materialLoad)} × 9.81 × ${fmt(values.gradeFactor)} = <b>${fmt(values.force, 1)} N</b>.</li>
      <li>Power at the pulley: ${fmt(values.force, 1)} × ${fmt(values.speed)} ÷ 1000 = <b>${fmt(values.loadPower, 2)} kW</b>.</li>
      <li>Motor sizing: max(${fmt(values.loadPower, 2)}, 0) × ${fmt(values.serviceFactor)} ÷ (${fmt(values.efficiency, 1)} / 100) = <b>${fmt(values.motorPower, 2)} kW</b>; estimated braking demand = <b>${fmt(values.brakingPower, 2)} kW</b>.</li>
      <li>Required material cross-section: ${fmt(values.throughput)} ÷ (3.6 × ${fmt(values.speed)} × ${fmt(values.density)}) = <b>${fmt(values.requiredArea, 4)} m²</b>.</li>
      <li>Drive speed: pulley ${fmt(values.pulleyRPM, 1)} RPM; motor-to-pulley reduction = ${fmt(values.motorRPM, 1)} ÷ ${fmt(values.pulleyRPM, 1)} = <b>${fmt(values.reduction, 1)}:1</b>.</li>
    </ol>`;
};

const renderConveyorVisualization = values => {
  const displayAngle = Math.max(-18, Math.min(18, values.angle * 0.5));
  const radians = displayAngle * Math.PI / 180;
  const x1 = 55;
  const y1 = 165;
  const length = 290;
  const x2 = x1 + length * Math.cos(radians);
  const y2 = y1 - length * Math.sin(radians);
  const supports = [0.3, 0.58, 0.82].map((ratio, index) => {
    const x = x1 + (x2 - x1) * ratio;
    const y = y1 + (y2 - y1) * ratio;
    return `<rect class="material" x="${x - 9}" y="${y - 18}" width="18" height="12" rx="2" transform="rotate(${-displayAngle} ${x} ${y - 12})"></rect>
      <line class="support" x1="${x}" y1="${y + 4}" x2="${x}" y2="${y + 25 + index * 2}"></line>`;
  }).join('');
  const maxPower = Math.max(values.motorPower, values.brakingPower, 0.001);
  const motorWidth = 170 * values.motorPower / maxPower;
  const brakeWidth = 170 * values.brakingPower / maxPower;
  const loadEffect = values.force < 0 ? 'Load assists travel; braking is required.' : 'Drive must overcome load resistance.';
  $('conveyorVisualization').innerHTML = `
    <div class="conveyor-visualization">
      <svg viewBox="0 0 760 285" role="img" aria-label="Conveyor profile and estimated motor and braking power">
        <title>Conveyor profile and drive power</title>
        <desc>Diagram shows the conveyor direction and actual incline, with scaled bars for motor power and braking demand.</desc>
        <defs>
          <marker id="conveyor-flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#2d72d9"></path></marker>
        </defs>
        <text x="28" y="28">Conveyor profile (schematic)</text>
        <line class="ground" x1="28" y1="220" x2="410" y2="220"></line>
        <line class="belt" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#conveyor-flow-arrow)"></line>
        <circle class="pulley" cx="${x1}" cy="${y1}" r="16"></circle>
        <circle class="pulley" cx="${x2}" cy="${y2}" r="16"></circle>
        ${supports}
        <text x="${x1 - 18}" y="${y1 + 43}">Tail</text>
        <text x="${x2 - 38}" y="${y2 - 27}">Drive pulley</text>
        <text x="30" y="260">Actual incline: ${Number(values.angle).toFixed(1)}°</text>
        <text x="30" y="279">${loadEffect}</text>
        <text x="445" y="28">Power requirements (scaled)</text>
        <text x="445" y="78">Motor</text>
        <line class="power-axis" x1="510" y1="92" x2="510" y2="210"></line>
        <rect class="motor-bar" x="510" y="60" width="${motorWidth}" height="26" rx="4"></rect>
        <text x="${Math.min(695, 518 + motorWidth)}" y="78">${Number(values.motorPower).toFixed(2)} kW</text>
        <text x="445" y="142">Brake</text>
        <rect class="brake-bar" x="510" y="124" width="${brakeWidth}" height="26" rx="4"></rect>
        <text x="${Math.min(695, 518 + brakeWidth)}" y="142">${Number(values.brakingPower).toFixed(2)} kW</text>
        <text x="445" y="192">Net pulley power: ${Number(values.loadPower).toFixed(2)} kW</text>
        <text x="445" y="220">Power bars share one scale.</text>
      </svg>
    </div>`;
};

window.calculateConveyor = () => {
  const base = commonConveyorInputs();
  if (![base.length,base.speed,base.density,base.throughput,base.motorRPM,base.serviceFactor,base.pulleyDiameter].every(n => Number.isFinite(n) && n > 0) ||
      !Number.isFinite(base.angle) || base.angle < -90 || base.angle > 90 ||
      !Number.isFinite(base.efficiency) || base.efficiency <= 0 || base.efficiency > 100 ||
      (conveyorMode === 'basic' && (!Number.isFinite(base.friction) || base.friction < 0)) ||
      !Number.isFinite(base.pulleyDiameter)) {
    showConveyorError('Check all existing inputs: required values must be positive, efficiency must be at most 100%, friction cannot be negative, and inclination must be from −90° to 90°.');
    showNotification('Check the conveyor inputs and try again.', 'error');
    return;
  }
  if (conveyorMode === 'advanced') {
    calculateIsoConveyor(base);
    return;
  }
  const massFlow = base.throughput / 3.6;
  const materialLoad = massFlow * base.length / base.speed;
  const gradeFactor = Math.sin(base.angle * Math.PI / 180) + base.friction * Math.cos(base.angle * Math.PI / 180);
  const force = materialLoad * 9.81 * gradeFactor;
  const loadPower = force * base.speed / 1000;
  const motorPower = Math.max(loadPower, 0) * base.serviceFactor / (base.efficiency / 100);
  const brakingPower = Math.max(-loadPower, 0) * base.serviceFactor;
  const pulleyRPM = 60 * base.speed / (Math.PI * base.pulleyDiameter / 1000);
  const reduction = base.motorRPM / pulleyRPM;
  const requiredArea = base.throughput / (3.6 * base.speed * base.density);
  const values = {...base, massFlow, materialLoad, gradeFactor, force, loadPower, motorPower, brakingPower, pulleyRPM, reduction, requiredArea};
  if (!Object.values(values).every(Number.isFinite)) {
    showConveyorError('These inputs produce values outside the supported calculation range. Check the inputs and try again.');
    showNotification('Calculated conveyor values are outside the supported numeric range', 'error');
    return;
  }
  $('conveyorResults').innerHTML = card(`<p>Material cross-section needed: ${requiredArea.toFixed(4)} m²</p><p>Net load tension ${force.toFixed(1)} N, power at pulley ${loadPower.toFixed(2)} kW</p><p>Drive motor size: ${motorPower.toFixed(2)} kW</p><p>Estimated braking demand at pulley: ${brakingPower.toFixed(2)} kW</p><p>Pulley ${pulleyRPM.toFixed(1)} RPM, reduction ${reduction.toFixed(1)}:1</p><p>Excludes belt and idler drag. Preliminary estimate only; check to ISO 5048 or CEMA.</p>`);
  renderConveyorCalculationSteps({...values, throughput:base.throughput, speed:base.speed, friction:base.friction, angle:base.angle, length:base.length, density:base.density, motorRPM:base.motorRPM, efficiency:base.efficiency, serviceFactor:base.serviceFactor});
  renderConveyorVisualization({...values, angle:base.angle});
  currentConveyorRecord = {
    mode: 'basic',
    inputs: base,
    outputs: {massFlow, materialLoad, gradeFactor, force, loadPower, motorPower, brakingPower, pulleyRPM, reduction, requiredArea},
    warnings: []
  };
  showNotification('Conveyor design calculated successfully', 'success');
};

const lengthFactor = length => {
  const lengths = [10,20,40,60,80,100,150,200,300,500,1000,2000];
  const factors = [4,2.5,2,1.85,1.78,1.68,1.5,1.4,1.28,1.18,1.09,1.05];
  if (length <= lengths[0]) return factors[0];
  if (length >= lengths[lengths.length - 1]) return factors[factors.length - 1];
  const upper = lengths.findIndex(value => value >= length);
  const ratio = (length - lengths[upper - 1]) / (lengths[upper] - lengths[upper - 1]);
  return factors[upper - 1] + ratio * (factors[upper] - factors[upper - 1]);
};
const nextStandard = (required, sizes) => sizes.find(size => size >= required) ?? null;
const renderIsoSteps = (base, values) => {
  const n = (value, digits = 3) => Number(value).toFixed(digits);
  $('conveyorCalculationSteps').innerHTML = `
    <ol class="conveyor-step-list">
      <li>Material mass per metre: mG = Q / (3.6v) = ${n(base.throughput)} / (3.6 × ${n(base.speed)}) = <b>${n(values.materialMass)} kg/m</b>.</li>
      <li>Rotating idler mass per metre: mR = mRc/ac + mRr/ar = ${n(base.carryMass)} / ${n(base.carrySpacing)} + ${n(base.returnMass)} / ${n(base.returnSpacing)} = <b>${n(values.idlerMass)} kg/m</b>.</li>
      <li>ISO length factor at L = ${n(base.length,1)} m: interpolate table values ${n(values.factorLowLength,1)} m (C=${n(values.factorLow,3)}) and ${n(values.factorHighLength,1)} m (C=${n(values.factorHigh,3)}) to obtain <b>C = ${n(values.lengthFactor,3)}</b>.</li>
      <li>Main resistance: FH = C f L g [mR + (2mB + mG) cos δ] = ${n(values.lengthFactor)} × ${n(base.idlerFriction)} × ${n(base.length,1)} × 9.81 × [${n(values.idlerMass)} + (2 × ${n(base.beltMass)} + ${n(values.materialMass)}) cos(${n(base.angle,1)}°)] = <b>${n(values.mainResistance,1)} N</b>.</li>
      <li>Slope resistance: FSt = mG g L sin δ = ${n(values.materialMass)} × 9.81 × ${n(base.length,1)} × sin(${n(base.angle,1)}°) = <b>${n(values.slopeResistance,1)} N</b>.</li>
      <li>Secondary/special resistance: FS = Ncleaners Bm × 300 + Lskirt × 150 = ${n(base.cleaners,0)} × ${n(values.beltWidthMetres)} × 300 + ${n(base.skirtLength)} × 150 = <b>${n(values.secondaryResistance,1)} N</b>.</li>
      <li>Effective tension: FU = FH + FSt + FS = ${n(values.mainResistance,1)} + ${n(values.slopeResistance,1)} + ${n(values.secondaryResistance,1)} = <b>${n(values.effectiveTension,1)} N</b>.</li>
      <li>Cross-section: Bm = ${n(values.beltWidthMetres,3)} m; b = 0.9Bm−0.05 = ${n(values.usableWidth,4)} m; l1 = 0.371Bm = ${n(values.centerWidth,4)} m; ls = max(0,(b−l1)/2) = ${n(values.sideWidth,4)} m; h1 = ls sin λ = ${n(values.sideWidth,4)} sin(${n(base.troughAngle,1)}°) = ${n(values.troughHeight,4)} m; b1 = l1+2ls cos λ = ${n(values.topWidth,4)} m; A1 = ((l1+b1)/2)h1 = <b>${n(values.troughArea,5)} m²</b>.</li>
      <li>Surcharge area: β = ${n(base.surchargeAngle,1)}° = ${n(values.surchargeRadians,5)} rad; A2 = (b1²/4)[β/sin²β−cot β] = (${n(values.topWidth,4)}² / 4)[${n(values.surchargeRadians,5)} / sin²(${n(values.surchargeRadians,5)}) − cot(${n(values.surchargeRadians,5)})] = <b>${n(values.surchargeArea,5)} m²</b>; Amax = A1+A2 = <b>${n(values.maxArea,5)} m²</b>.</li>
      <li>Required material area: Areq = Q / (3.6vρ) = ${n(base.throughput)} / (3.6 × ${n(base.speed)} × ${n(base.density,1)}) = <b>${n(values.requiredArea,5)} m²</b>; fill = Areq/Amax × 100 = <b>${n(values.fillPercent,1)}%</b>.</li>
      <li>Drive slip factor: α = ${n(base.wrapAngle,1)}° = ${n(values.wrapAngleRadians,5)} rad; Cw = 1/(e^(μp α)−1) = 1/(e^(${n(base.pulleyFriction)} × ${n(values.wrapAngleRadians,5)})−1) = <b>${n(values.slipFactor,5)}</b>.</li>
      <li>Slack tension: T2,slip = |FU|Cw = <b>${n(values.slipTension,1)} N</b>; Tminimum,sag = (mB+mG)gac/[8(sag%/100)] = (${n(base.beltMass)}+${n(values.materialMass)}) × 9.81 × ${n(base.carrySpacing)} / [8 × (${n(base.maxSag)} / 100)] = <b>${n(values.sagTension,1)} N</b>; T2 = max(...) = <b>${n(values.slackTension,1)} N</b>.</li>
      <li>Tight tension: T1 = T2 + max(FU,0) = ${n(values.slackTension,1)} + max(${n(values.effectiveTension,1)},0) = <b>${n(values.tightTension,1)} N</b>; Tunit = T1/B = ${n(values.tightTension,1)} / ${n(base.beltWidth,0)} = <b>${n(values.unitTension,3)} N/mm</b>; required carcass rating = Tunit × SFbelt (${n(base.beltSafetyFactor)}) = <b>${n(values.requiredRating,1)} N/mm</b>, recommend <b>${values.standardBelt ? `${values.standardBelt} N/mm EP` : 'above listed EP ratings'}</b>.</li>
      <li>Pulley power Pp = FU v / 1000 = ${n(values.effectiveTension,1)} × ${n(base.speed)} / 1000 = <b>${n(values.pulleyPower,2)} kW</b>; motor = max(${n(values.pulleyPower,2)},0) × SF (${n(base.serviceFactor)}) / η (${n(base.efficiency)} / 100) = <b>${n(values.motorPower,2)} kW</b>, next IEC size <b>${values.standardMotor ? `${n(values.standardMotor,2)} kW` : 'above listed sizes'}</b>.</li>
      <li>Pulley speed Np = 60v/[π(Dp/1000)] = 60 × ${n(base.speed)} / [π × (${n(base.pulleyDiameter,1)} / 1000)] = <b>${n(values.pulleyRPM,1)} RPM</b>; gearbox ratio = Nmotor/Np = ${n(base.motorRPM,1)} / ${n(values.pulleyRPM,1)} = <b>${n(values.reduction,2)}:1</b>; shaft torque = 9550|Pp|/Np = 9550 × |${n(values.pulleyPower,2)}| / ${n(values.pulleyRPM,1)} = <b>${n(values.shaftTorque,1)} N·m</b>.</li>
      <li>Gravity take-up counterweight = 2T2/g = 2 × ${n(values.slackTension,1)} / 9.81 = <b>${n(values.counterweight,1)} kg</b>; holdback demand = max(FSt−0.5FH,0) × (Dp/1000)/2 = max(${n(values.slopeResistance,1)}−0.5 × ${n(values.mainResistance,1)},0) × (${n(base.pulleyDiameter,1)}/1000)/2 = <b>${n(values.holdbackTorque,1)} N·m</b>.</li>
    </ol>`;
};
const renderIsoVisualization = (base, values) => {
  const displayAngle = Math.max(-18, Math.min(18, base.angle * 0.5));
  const radians = displayAngle * Math.PI / 180;
  const x1 = 52, y1 = 155, length = 285;
  const x2 = x1 + length * Math.cos(radians), y2 = y1 - length * Math.sin(radians);
  const supports = [0.3,0.58,0.82].map((ratio,index) => {
    const x = x1 + (x2-x1)*ratio, y = y1 + (y2-y1)*ratio;
    return `<line class="support" x1="${x}" y1="${y+3}" x2="${x}" y2="${y+25+index*2}"></line>`;
  }).join('');
  const forceRows = [['FH',values.mainResistance],['FSt',values.slopeResistance],['FS',values.secondaryResistance]];
  const forceMax = Math.max(...forceRows.map(([,value]) => Math.abs(value)),1);
  const tensionMax = Math.max(values.tightTension,values.slackTension,1);
  const powerMax = Math.max(Math.abs(values.pulleyPower),values.motorPower,0.001);
  const forceBars = forceRows.map(([label,value],index) => {
    const y = 72 + index*34, width = 150*Math.abs(value)/forceMax;
    return `<text x="430" y="${y+14}">${label}</text><rect class="force-bar" x="466" y="${y}" width="${width}" height="20" rx="3"></rect><text x="${Math.min(713,471+width)}" y="${y+14}">${fmtConveyor(value,0)} N</text>`;
  }).join('');
  const tensionBars = [['T1',values.tightTension],['T2',values.slackTension]].map(([label,value],index) => {
    const y = 198 + index*30, width = 150*value/tensionMax;
    return `<text x="430" y="${y+14}">${label}</text><rect class="tension-bar" x="466" y="${y}" width="${width}" height="20" rx="3"></rect><text x="${Math.min(713,471+width)}" y="${y+14}">${fmtConveyor(value,0)} N</text>`;
  }).join('');
  const powerWidth = 150*Math.abs(values.pulleyPower)/powerMax;
  const powerClass = values.pulleyPower < 0 ? 'brake-bar' : 'power-bar';
  $('conveyorVisualization').innerHTML = `<div class="conveyor-visualization"><svg viewBox="0 0 760 285" role="img" aria-label="Conveyor profile with ISO force, belt tension, and pulley power breakdown"><title>ISO 5048 conveyor profile, forces, tensions, and power</title><line class="ground" x1="25" y1="220" x2="390" y2="220"></line><line class="belt" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"></line><circle class="pulley" cx="${x1}" cy="${y1}" r="15"></circle><circle class="pulley" cx="${x2}" cy="${y2}" r="15"></circle>${supports}<text x="${x1-20}" y="${y1+42}">Tail</text><text x="${x2-40}" y="${y2-25}">Drive</text><text x="25" y="260">Incline ${fmtConveyor(base.angle,1)}° · ${fmtConveyor(base.length,1)} m</text><text x="420" y="28">Resistance forces (scaled)</text>${forceBars}<text x="420" y="180">Belt tensions (scaled)</text>${tensionBars}<text x="430" y="270">Pp</text><rect class="${powerClass}" x="466" y="256" width="${powerWidth}" height="14" rx="3"></rect><text x="${Math.min(713,471+powerWidth)}" y="269">${fmtConveyor(values.pulleyPower,2)} kW</text></svg></div>`;
};
const calculateIsoConveyor = base => {
  const iso = isoConveyorInputs();
  const finite = [...Object.values(iso), ...Object.entries(base).filter(([key]) => key !== 'friction').map(([,value]) => value)];
  if (!finite.every(Number.isFinite) || iso.beltWidth <= 0 || iso.beltMass <= 0 ||
      iso.carryMass < 0 || iso.returnMass < 0 || iso.carrySpacing <= 0 || iso.returnSpacing <= 0 ||
      iso.idlerFriction < 0 || iso.pulleyFriction <= 0 || iso.cleaners < 0 || !Number.isInteger(iso.cleaners) ||
      iso.skirtLength < 0 || iso.maxSag <= 0 || iso.maxSag >= 100 || iso.beltSafetyFactor <= 0 ||
      iso.surchargeAngle < 0 || iso.surchargeAngle >= 90) {
    showConveyorError('Check the ISO inputs: masses and friction must be non-negative, spacings and safety factors positive, cleaners a non-negative integer, sag below 100%, and surcharge angle from 0° to below 90°.');
    showNotification('Check the ISO 5048 inputs and try again.', 'error');
    return;
  }
  const g = 9.81, beltWidthMetres = iso.beltWidth / 1000;
  const angle = base.angle * Math.PI / 180, trough = iso.troughAngle * Math.PI / 180, surcharge = iso.surchargeAngle * Math.PI / 180;
  const materialMass = base.throughput / (3.6 * base.speed);
  const idlerMass = iso.carryMass / iso.carrySpacing + iso.returnMass / iso.returnSpacing;
  const lengthFactorValue = lengthFactor(base.length);
  const tableLengths = [10,20,40,60,80,100,150,200,300,500,1000,2000];
  const tableFactors = [4,2.5,2,1.85,1.78,1.68,1.5,1.4,1.28,1.18,1.09,1.05];
  const lowerIndex = base.length <= 10 ? 0 : base.length >= 2000 ? 11 : tableLengths.findIndex(length => length >= base.length)-1;
  const upperIndex = base.length <= 10 ? 0 : base.length >= 2000 ? 11 : lowerIndex+1;
  const b = 0.9*beltWidthMetres-0.05, centerWidth = 0.371*beltWidthMetres;
  const sideWidth = Math.max(0,(b-centerWidth)/2);
  const h1 = sideWidth*Math.sin(trough);
  const b1 = centerWidth+2*sideWidth*Math.cos(trough);
  const troughArea = ((centerWidth+b1)/2)*h1;
  const surchargeTerm = surcharge === 0 ? 0 : surcharge < 0.001
    ? (2*surcharge/3)+(4*surcharge**3/45)
    : surcharge/(Math.sin(surcharge)**2)-1/Math.tan(surcharge);
  const surchargeArea = b1*b1/4*surchargeTerm;
  const maxArea = troughArea+surchargeArea;
  const requiredArea = base.throughput/(3.6*base.speed*base.density);
  if (!(maxArea > 0) || !Number.isFinite(maxArea)) {
    showConveyorError('This belt width and trough configuration produces no usable carrying cross-section. Increase the trough angle or belt width.');
    showNotification('The selected belt geometry has no usable capacity.', 'error');
    return;
  }
  const fillPercent = requiredArea/maxArea*100;
  const mainResistance = lengthFactorValue*iso.idlerFriction*base.length*g*(idlerMass+(2*iso.beltMass+materialMass)*Math.cos(angle));
  const slopeResistance = materialMass*g*base.length*Math.sin(angle);
  const secondaryResistance = iso.cleaners*beltWidthMetres*300+iso.skirtLength*150;
  const effectiveTension = mainResistance+slopeResistance+secondaryResistance;
  const alpha = iso.wrapAngle*Math.PI/180;
  const slipFactor = 1/(Math.exp(iso.pulleyFriction*alpha)-1);
  const slipTension = Math.abs(effectiveTension)*slipFactor;
  const sagTension = (iso.beltMass+materialMass)*g*iso.carrySpacing/(8*(iso.maxSag/100));
  const slackTension = Math.max(slipTension,sagTension);
  const tightTension = slackTension+Math.max(effectiveTension,0);
  const unitTension = tightTension/iso.beltWidth;
  const requiredRating = unitTension*iso.beltSafetyFactor;
  const standardBelt = nextStandard(requiredRating,[200,315,400,500,630,800,1000,1250,1600,2000]);
  const pulleyPower = effectiveTension*base.speed/1000;
  const motorPower = Math.max(pulleyPower,0)*base.serviceFactor/(base.efficiency/100);
  const standardMotor = nextStandard(motorPower,[0.75,1.1,1.5,2.2,3,4,5.5,7.5,11,15,18.5,22,30,37,45,55,75,90,110,132,160,200,250,315,355,400]);
  const pulleyRPM = 60*base.speed/(Math.PI*(base.pulleyDiameter/1000));
  const reduction = base.motorRPM/pulleyRPM;
  const shaftTorque = 9550*Math.abs(pulleyPower)/pulleyRPM;
  const counterweight = 2*slackTension/g;
  const holdbackTorque = base.angle > 0 && slopeResistance > 0.5*mainResistance
    ? (slopeResistance-0.5*mainResistance)*(base.pulleyDiameter/1000)/2 : 0;
  const values = {materialMass,idlerMass,lengthFactor:lengthFactorValue,factorLowLength:tableLengths[lowerIndex],factorHighLength:tableLengths[upperIndex],factorLow:tableFactors[lowerIndex],factorHigh:tableFactors[upperIndex],mainResistance,slopeResistance,secondaryResistance,effectiveTension,beltWidthMetres,usableWidth:b,centerWidth,sideWidth,troughHeight:h1,topWidth:b1,troughArea,surchargeArea,surchargeRadians:surcharge,maxArea,wrapAngleRadians:alpha,requiredArea,fillPercent,slipFactor,slipTension,sagTension,slackTension,tightTension,unitTension,requiredRating,standardBelt,pulleyPower,motorPower,standardMotor,pulleyRPM,reduction,shaftTorque,counterweight,holdbackTorque};
  if (!Object.values(values).filter(value => typeof value === 'number').every(Number.isFinite)) {
    showConveyorError('These ISO inputs produce values outside the supported calculation range. Check the inputs and try again.');
    showNotification('Calculated ISO values are outside the supported numeric range.', 'error');
    return;
  }
  const warnings = [];
  if (fillPercent > 85) warnings.push('Fill above 85%: spillage risk.');
  if (fillPercent < 25) warnings.push('Fill below 25%: belt may be oversized or belt speed too high.');
  if (base.pulleyDiameter < 250 || pulleyRPM > 250) warnings.push('Small/fast drive pulley: belt bending fatigue risk.');
  if (holdbackTorque > 0) warnings.push('Uphill conveyor requires a holdback/backstop.');
  const beltRatingLabel = standardBelt ? `${standardBelt} N/mm EP` : 'Above listed EP ratings';
  const motorRatingLabel = standardMotor ? `${fmtConveyor(standardMotor,2)} kW` : 'Above listed IEC sizes';
  $('conveyorResults').innerHTML = `
    ${conveyorCard('Capacity & Belt Fit',[
      ['Required material area',`${fmtConveyor(requiredArea,5)} m²`],
      ['Maximum belt cross-section',`${fmtConveyor(maxArea,5)} m²`],
      ['Belt fill',`${fmtConveyor(fillPercent,1)}%`],
      ['Recommended EP belt rating',beltRatingLabel]
    ])}
    ${conveyorCard('Forces & Tensions',[
      ['Main resistance FH',`${fmtConveyor(mainResistance,1)} N`],
      ['Slope resistance FSt',`${fmtConveyor(slopeResistance,1)} N`],
      ['Secondary/special resistance FS',`${fmtConveyor(secondaryResistance,1)} N`],
      ['Effective tension FU',`${fmtConveyor(effectiveTension,1)} N`],
      ['Tight-side tension T1',`${fmtConveyor(tightTension,1)} N`],
      ['Slack-side tension T2',`${fmtConveyor(slackTension,1)} N`],
      ['Sag-limited minimum Tension',`${fmtConveyor(sagTension,1)} N`],
      ['Take-up counterweight',`${fmtConveyor(counterweight,1)} kg`]
    ])}
    ${conveyorCard('Drive & Safety',[
      ['Pulley power',`${fmtConveyor(pulleyPower,2)} kW${pulleyPower < 0 ? ` (braking demand ${fmtConveyor(Math.abs(pulleyPower),2)} kW)` : ''}`],
      ['Calculated motor / standard IEC motor',`${fmtConveyor(motorPower,2)} kW / ${motorRatingLabel}`],
      ['Pulley speed',`${fmtConveyor(pulleyRPM,1)} RPM`],
      ['Gearbox ratio',`${fmtConveyor(reduction,2)}:1`],
      ['Output shaft torque',`${fmtConveyor(shaftTorque,1)} N·m`],
      ['Holdback torque',`${fmtConveyor(holdbackTorque,1)} N·m`]
    ])}
    ${warnings.length ? `<div class="result-card conveyor-warnings"><h4>Engineering Warnings</h4><div class="conveyor-warning-badges">${warnings.map(text=>`<span class="conveyor-warning-badge">⚠ ${text}</span>`).join('')}</div></div>` : '<div class="result-card"><p>No configured sanity warnings.</p></div>'}
    <p>Preliminary sizing estimate; verify loads, standards, and component ratings with the project engineer.</p>`;
  renderIsoSteps({...base,...iso},values);
  renderIsoVisualization(base,values);
  currentConveyorRecord = {mode:'advanced',inputs:{...base,...iso},outputs:values,warnings};
  showNotification('ISO 5048 conveyor design calculated successfully', 'success');
};

window.saveConveyorToHistory = () => {
  if (!currentConveyorRecord || currentConveyorRecord.mode !== conveyorMode) {
    showNotification('Calculate the current conveyor mode before saving.', 'warning');
    return;
  }
  const currentInputs = conveyorMode === 'advanced'
    ? {...commonConveyorInputs(),...isoConveyorInputs()}
    : commonConveyorInputs();
  if (JSON.stringify(currentInputs) !== JSON.stringify(currentConveyorRecord.inputs)) {
    showNotification('Inputs have changed since the last calculation. Recalculate before saving.', 'warning');
    return;
  }
  const historyItem = {
    id: Date.now(),
    type: 'conveyor',
    method: conveyorMode === 'advanced' ? 'Advanced (ISO 5048)' : 'Basic (Quick)',
    mode: conveyorMode,
    inputs: currentConveyorRecord.inputs,
    results: currentConveyorRecord.outputs,
    warnings: currentConveyorRecord.warnings,
    timestamp: new Date().toISOString()
  };
  calculationHistory.unshift(historyItem);
  if (calculationHistory.length > 50) calculationHistory = calculationHistory.slice(0,50);
  localStorage.setItem('calcHistory',JSON.stringify(calculationHistory));
  updateDashboard();
  if (typeof loadHistory === 'function') loadHistory();
  showNotification('Conveyor design saved to history', 'success');
};
window.optimizeConveyor = () => {
  window.calculateConveyor();
  if (!currentConveyorRecord || currentConveyorRecord.mode !== conveyorMode) return;
  const motorSizes = [0.75,1.1,1.5,2.2,3,4,5.5,7.5,11,15,18.5,22,30,37,45,55,75,90,110,132,160,200,250,315,355,400];
  const recommendedMotor = nextStandard(currentConveyorRecord.outputs.motorPower,motorSizes);
  let recommendation = recommendedMotor ? `Next standard IEC motor: ${fmtConveyor(recommendedMotor,2)} kW.` : 'Motor requirement exceeds listed IEC sizes.';
  if (conveyorMode === 'advanced') {
    const {standardBelt,requiredRating} = currentConveyorRecord.outputs;
    recommendation += ` Recommended EP belt rating: ${standardBelt ? `${standardBelt} N/mm` : 'above listed ratings'} (calculated ${fmtConveyor(requiredRating,1)} N/mm).`;
  } else recommendation += ' Switch to Advanced (ISO 5048) to size an EP belt rating from belt width, sag, and tension.';
  $('conveyorResults').insertAdjacentHTML('beforeend',card(`<h4>Recommendation for Current Inputs</h4><p>${recommendation}</p><p>No design inputs were changed. Review the engineering warnings before selection.</p>`));
  showNotification('Sizing recommendations added for the current inputs.', 'success');
};

// ---- Honest messages for features that did nothing or showed made-up data ----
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

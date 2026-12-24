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
      <li>Power at the pulley: ${fmt(values.force, 1)} × ${fmt(values.speed)} ÷ 1000 = <b>${fmt(values.loadPower, 3)} kW</b>.</li>
      <li>Motor sizing: max(${fmt(values.loadPower, 3)}, 0) × ${fmt(values.serviceFactor)} ÷ (${fmt(values.efficiency, 1)} / 100) = <b>${fmt(values.motorPower, 3)} kW</b>; estimated braking demand = <b>${fmt(values.brakingPower, 3)} kW</b>.</li>
      <li>Required material cross-section: ${fmt(values.throughput)} ÷ (3.6 × ${fmt(values.speed)} × ${fmt(values.density)}) = <b>${fmt(values.requiredArea, 5)} m²</b>.</li>
      <li>Drive speed: pulley ${fmt(values.pulleyRPM, 1)} RPM; motor-to-pulley reduction = ${fmt(values.motorRPM, 1)} ÷ ${fmt(values.pulleyRPM, 1)} = <b>${fmt(values.reduction, 2)}:1</b>.</li>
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
        <text x="${x1 - 18}" y="${y1 + 59}">Tail</text>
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
  const [L,a,v,rho,Q,rpm,eff,K,f,D] = ['conveyorLength','inclinationAngle','beltSpeed','materialDensity','throughput','motorRPM','efficiency','serviceFactor','frictionCoeff','pulleyDia'].map(num);
  if (![L,v,rho,Q,rpm,K,D].every(n => Number.isFinite(n) && n > 0) || !Number.isFinite(a) ||
      a < -90 || a > 90 || !Number.isFinite(eff) || eff <= 0 || eff > 100 ||
      !Number.isFinite(f) || f < 0) {
    $('conveyorResults').innerHTML = card('<p>Check all inputs: values must be finite and positive, efficiency must be at most 100%, friction cannot be negative, and inclination must be from −90° to 90°.</p>', true);
    $('conveyorCalculationSteps').innerHTML = '';
    $('conveyorVisualization').innerHTML = '';
    showNotification('Check the conveyor inputs and try again.', 'error');
    return;
  }
  const massFlow = Q / 3.6;
  const materialLoad = massFlow * L / v;
  const gradeFactor = Math.sin(a * Math.PI / 180) + f * Math.cos(a * Math.PI / 180);
  const F = materialLoad * 9.81 * gradeFactor; // N, load only
  const loadPower = F*v/1000;
  const motorPower = Math.max(loadPower, 0)*K/(eff/100);
  const brakingPower = Math.max(-loadPower, 0)*K;
  const pulleyRPM = 60*v/(Math.PI*D/1000);
  const reduction = rpm/pulleyRPM;
  const requiredArea = massFlow/v/rho;
  if (![massFlow,materialLoad,gradeFactor,F,loadPower,motorPower,brakingPower,pulleyRPM,reduction,requiredArea].every(Number.isFinite)) {
    $('conveyorResults').innerHTML = card('<p>These inputs produce values outside the supported calculation range. Check the inputs and try again.</p>', true);
    $('conveyorCalculationSteps').innerHTML = '';
    $('conveyorVisualization').innerHTML = '';
    return showNotification('Calculated conveyor values are outside the supported numeric range', 'error');
  }
  $('conveyorResults').innerHTML = card(`<p>Material cross-section needed: ${requiredArea.toFixed(4)} m²</p><p>Net load tension ${F.toFixed(0)} N, power at pulley ${loadPower.toFixed(2)} kW</p><p>Drive motor size: ${motorPower.toFixed(2)} kW</p><p>Estimated braking demand at pulley: ${brakingPower.toFixed(2)} kW</p><p>Pulley ${pulleyRPM.toFixed(1)} RPM, reduction ${reduction.toFixed(1)}:1</p><p>Excludes belt and idler drag. Preliminary estimate only; check to ISO 5048 or CEMA.</p>`);
  const values = {length:L,angle:a,speed:v,density:rho,throughput:Q,motorRPM:rpm,efficiency:eff,serviceFactor:K,friction:f,massFlow,materialLoad,force:F,loadPower,motorPower,brakingPower,pulleyRPM,reduction,requiredArea};
  renderConveyorCalculationSteps(values);
  renderConveyorVisualization(values);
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

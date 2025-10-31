// --------- Constantes y datos base ---------
const OFFICIAL_VENTA = 6.96;  // precio inicial
const PARALLEL       = 12.04; // referencia para expectativa
const DAYS_DEFAULT   = 360;

const cityDefaults = [
  { key:'lp',   name:'La Paz',     value: 7000000 },
  { key:'cbba', name:'Cochabamba', value: 8000000 },
  { key:'scz',  name:'Santa Cruz', value: 16000000 },
];

// --------- Utilidades ---------
const fmt = new Intl.NumberFormat('es-BO');
const fmtUsd = x => fmt.format(Math.round(x));
const clamp  = (x,a,b)=> Math.max(a, Math.min(b, x));

// --------- UI: sliders de ciudades ---------
const cityContainer = document.getElementById('city-offer');
const totalOfferEl  = document.getElementById('total-offer');
const cityInputs    = {};

function makeCitySlider(cfg){
  const wrap = document.createElement('div');
  wrap.className = 'row between';
  const label = document.createElement('label');
  label.textContent = cfg.name;
  const input = document.createElement('input');
  input.type='range'; input.min='0'; input.max='25000000'; input.step='50000'; input.value=cfg.value;
  input.style.width='65%';
  const out = document.createElement('output');
  out.className='mono';
  function sync(){ out.textContent = `${fmtUsd(+input.value)} USD/día`; refreshTotalOffer(); }
  input.addEventListener('input', sync); sync();
  wrap.appendChild(label); wrap.appendChild(input); wrap.appendChild(out);
  cityContainer.appendChild(wrap);
  return input;
}
function refreshTotalOffer(){
  const total = Object.values(cityInputs).reduce((acc,el)=>acc + +el.value, 0);
  totalOfferEl.textContent = fmtUsd(total);
}
cityDefaults.forEach(c => cityInputs[c.key] = makeCitySlider(c));
document.getElementById('btn-reset-cities').addEventListener('click', ()=>{
  Object.values(cityInputs).forEach((el,i)=>{ el.value = cityDefaults[i].value; el.dispatchEvent(new Event('input')); });
  refreshTotalOffer();
});
refreshTotalOffer();

// --------- Parámetros comunes ---------
const pbase = document.getElementById('pbase');      pbase.value = OFFICIAL_VENTA;
const horizon = document.getElementById('horizon');  horizon.value = DAYS_DEFAULT;
const newsShock = document.getElementById('newsShock'); newsShock.value = 0;
const setOut = (id,val)=> document.getElementById(id).textContent = val;

setOut('pbaseVal', OFFICIAL_VENTA.toFixed(2));
setOut('horizonVal', `${DAYS_DEFAULT} días`);
setOut('newsShockVal', `0%`);

pbase.addEventListener('input',   ()=> setOut('pbaseVal', (+pbase.value).toFixed(2)));
horizon.addEventListener('input', ()=> setOut('horizonVal', `${horizon.value} días`));
newsShock.addEventListener('input',()=> setOut('newsShockVal', `${newsShock.value}%`));

// --------- Selector de modelo ---------
let currentModel = 'des';
let lastResult   = null;

document.querySelectorAll('.tab').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    document.querySelectorAll('.tab').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    currentModel = btn.dataset.tab;
    document.querySelectorAll('.pane').forEach(p=>p.classList.add('hidden'));
    document.querySelector(`[data-pane="${currentModel}"]`).classList.remove('hidden');
    if (lastResult) render(lastResult);
  });
});

// --------- Parámetros de cada modelo ---------
// DES
const lambda = document.getElementById('lambda'); lambda.value = 120;
const mu     = document.getElementById('mu');     mu.value     = 200;
const kq     = document.getElementById('kq');     kq.value     = 0.010;
setOut('lambdaVal', lambda.value);
setOut('muVal', mu.value);
setOut('kqVal', (+kq.value).toFixed(3));
lambda.addEventListener('input', ()=> setOut('lambdaVal', lambda.value));
mu.addEventListener('input',     ()=> setOut('muVal',     mu.value));
kq.addEventListener('input',     ()=> setOut('kqVal',     (+kq.value).toFixed(3)));

// SD
const elas  = document.getElementById('elas');  elas.value  = 0.9;
const alpha = document.getElementById('alpha'); alpha.value = 0.02;
const beta  = document.getElementById('beta');  beta.value  = 0.15;
setOut('elasVal',  elas.value);
setOut('alphaVal', (+alpha.value).toFixed(3));
setOut('betaVal',  beta.value);
elas.addEventListener('input',  ()=> setOut('elasVal',  elas.value));
alpha.addEventListener('input', ()=> setOut('alphaVal', (+alpha.value).toFixed(3)));
beta.addEventListener('input',  ()=> setOut('betaVal',  beta.value));

// ABM
const nAgents = document.getElementById('nAgents'); nAgents.value = 800;
const gamma   = document.getElementById('gamma');   gamma.value   = 0.40;
const noise   = document.getElementById('noise');   noise.value   = 0.20;
setOut('nAgentsVal', nAgents.value);
setOut('gammaVal',   gamma.value);
setOut('noiseVal',   noise.value);
nAgents.addEventListener('input', ()=> setOut('nAgentsVal', nAgents.value));
gamma.addEventListener('input',   ()=> setOut('gammaVal',   gamma.value));
noise.addEventListener('input',   ()=> setOut('noiseVal',   noise.value));

// --------- Modelos ---------
const getOfferPerDay = ()=> Object.values(cityInputs).reduce((a,el)=>a + +el.value, 0);

function runDES(days,P0,offerPerDay,lambdaHour,muHour,sensQ,shockPct){
  const hours=8; let P=P0; let E=P0*(1+shockPct/100);
  const price=[],exp=[],offer=[],demand=[],labels=[];
  for(let t=0;t<days;t++){
    const lam=lambdaHour*hours; const muD=muHour*hours;
    const rho=Math.min(lam/muD,0.999);
    const Wq=rho/(muD-lam+1e-6);                // espera promedio aprox.
    const markup=Math.max(0, sensQ*Wq*1000);     // pequeño efecto por cola

    const ticket=500; // USD por cliente
    const D=lam*ticket*Math.max(0.2,1-(P-E)*0.15);
    const S=offerPerDay;

    const imbalance=(D-S)/Math.max(1,S);
    P=clamp(P*(1+0.010*imbalance)*(1+markup), 5.5, 100);
    E=E+0.08*(P-E); E*=(1-0.002);

    price.push(P); exp.push(E); offer.push(S); demand.push(D); labels.push(`día ${t+1}`);
  }
  return {labels,price,exp,offer,demand};
}

function runSD(days,P0,offerPerDay,eps,alpha,beta,shockPct){
  let P=P0; let E=P0*(1+shockPct/100);
  const price=[],exp=[],offer=[],demand=[],labels=[];
  for(let t=0;t<days;t++){
    const S=offerPerDay; const D0=S*1.05;
    const D=D0*Math.pow(Math.max(0.2,E/P),eps);
    const imbalance=(D-S)/Math.max(1,S);
    P=clamp(P*(1+alpha*imbalance), 5.5, 100);
    E=E+beta*(P-E); E*=(1-0.001);

    price.push(P); exp.push(E); offer.push(S); demand.push(D); labels.push(`día ${t+1}`);
  }
  return {labels,price,exp,offer,demand};
}

function runABM(days,P0,offerPerDay,N,gamma,noise,shockPct){
  let P=P0; let E=P0*(1+shockPct/100);
  const price=[],exp=[],offer=[],demand=[],labels=[]; let mom=0;
  const types=new Array(N).fill(0).map(()=>{
    const u=Math.random(); return u<0.5?'hogar':(u<0.8?'imp':'spec');
  });
  const ticketByType=t=> t==='hogar'?200:(t==='imp'?1200:800);

  for(let t=0;t<days;t++){
    const ret=(t===0)?0:(P-price[price.length-1]||0)/(price[price.length-1]||P);
    mom=0.8*mom+0.2*ret;
    let D=0;
    for(const ty of types){
      const desire=gamma*mom+0.3*((E-P)/P)+(Math.random()-0.5)*noise;
      const pBuy=1/(1+Math.exp(-6*desire));
      D+=pBuy*ticketByType(ty);
    }
    const S=offerPerDay; const imbalance=(D-S)/Math.max(1,S);
    P=clamp(P*(1+0.015*imbalance), 5.5, 100);
    E=E+0.12*(P-E); E*=(1-0.001);

    price.push(P); exp.push(E); offer.push(S); demand.push(D); labels.push(`día ${t+1}`);
  }
  return {labels,price,exp,offer,demand};
}

// --------- Canvas / Gráficos ---------
const priceCanvas = document.getElementById('priceChart');
const flowCanvas  = document.getElementById('flowChart');
const px = priceCanvas.getContext('2d');
const fx = flowCanvas.getContext('2d');

function clear(ctx, canvas){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle="#fff"; ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.strokeStyle="#e5e7eb"; ctx.lineWidth=1;
  ctx.strokeRect(0.5,0.5,canvas.width-1,canvas.height-1);
}

function scaleSeries(series, w, h, pad=30){
  const n=series.length; const min=Math.min(...series), max=Math.max(...series);
  const xs=series.map((_,i)=> pad + (w-2*pad)*i/(Math.max(1,n-1)));
  const ys=series.map(v => pad + (h-2*pad) * (1 - (v-min)/(max-min || 1)));
  return {xs, ys};
}

function drawLine(ctx, xs, ys, color, width=2){
  ctx.strokeStyle=color; ctx.lineWidth=width; ctx.beginPath();
  xs.forEach((x,i)=>{ if(i) ctx.lineTo(xs[i], ys[i]); else ctx.moveTo(xs[i], ys[i]); });
  ctx.stroke();
}

function drawPrice(res){
  clear(px, priceCanvas);
  if(!res.price?.length) return;
  const sim = scaleSeries(res.price, priceCanvas.width, priceCanvas.height);
  const exp = scaleSeries(res.exp,   priceCanvas.width, priceCanvas.height);
  drawLine(px, exp.xs, exp.ys, "#7c3aed", 1.8);  // expectativa
  drawLine(px, sim.xs, sim.ys, "#1f6feb", 2.4);  // simulación
}

function drawFlow(res){
  clear(fx, flowCanvas);
  if(!res.offer?.length) return;
  const off = scaleSeries(res.offer, flowCanvas.width, flowCanvas.height);
  const dem = scaleSeries(res.demand, flowCanvas.width, flowCanvas.height);
  drawLine(fx, off.xs, off.ys, "#10b981", 2.2);   // oferta
  drawLine(fx, dem.xs, dem.ys, "#ef4444", 2.2);   // demanda
}

// --------- Render / Métricas ---------
const metricsUl = document.getElementById('metrics');

function render(res){
  drawPrice(res);
  drawFlow(res);
  if(!res.price?.length) { metricsUl.innerHTML=''; return; }

  const maxP=Math.max(...res.price), minP=Math.min(...res.price), lastP=res.price[res.price.length-1];
  const vol=res.price.reduce((a,x,i,arr)=> i? a+Math.abs((x-arr[i-1])/arr[i-1]):a,0)/Math.max(1,res.price.length-1);
  metricsUl.innerHTML = `
    <li>Precio inicial: <b class="mono">${(+pbase.value).toFixed(2)}</b> Bs/USD</li>
    <li>Precio final: <b class="mono">${lastP.toFixed(2)}</b> Bs/USD</li>
    <li>Mín–Máx: <span class="mono">${minP.toFixed(2)} – ${maxP.toFixed(2)}</span></li>
    <li>Volatilidad media diaria: <span class="mono">${(vol*100).toFixed(2)}%</span></li>
    <li>Oferta diaria: <span class="mono">${fmtUsd(res.offer[0])}</span> USD</li>`;
}

// --------- Ejecutar ---------
function run(){
  const days = +document.getElementById('horizon').value;
  const P0   = +document.getElementById('pbase').value;
  const Sday = getOfferPerDay();
  const shock= +document.getElementById('newsShock').value;

  let res;
  if(currentModel==='des'){
    res = runDES(days,P0,Sday,+lambda.value,+mu.value,+kq.value,shock);
  }else if(currentModel==='sd'){
    res = runSD(days,P0,Sday,+elas.value,+alpha.value,+beta.value,shock);
  }else{
    res = runABM(days,P0,Sday,+nAgents.value,+gamma.value,+noise.value,shock);
  }
  lastResult = res; render(res);
}
document.getElementById('btn-run').addEventListener('click', run);

// Primer render
run();

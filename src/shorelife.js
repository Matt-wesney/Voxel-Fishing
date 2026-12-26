import cues from './shorelife-cues.js';
import { SCENE_SPOTS } from './composition.js';
import { publicAssetUrl } from './asset-url.js';
import { createSeededRandom } from './review-seed.js';

// Weights describe frequency, independently of playback level.
export function habitat({spot, season, night, wind}) {
  const frozen = season === 'winter';
  const trees = spot === 'pines';
  const cove = spot === 'moonfall';
  const warm = season === 'summer' || season === 'spring';
  return [
    {wood: 1, ice: frozen ? (cove ? 4 : 2) : 0,
      shore: frozen ? 0 : 2 + wind, grass: frozen || trees ? 0 : .5 + wind * 3,
      leaves: season === 'autumn' ? 2 + wind : 0},
    {pine: (trees ? 3 : .45) * (1-night), wings: 1-night*.85,
      forest: (frozen ? .3 : 2) * (1-night), fish: frozen ? 0 : .8,
      loon: frozen ? 0 : cove ? 2 : .45,
      marsh: warm && !trees ? night * 2 : 0, insects: warm ? night * 3 : 0}
  ];
}

// Positions are in metres relative to the angler, in world axes. The cast
// vector points out over water, with the tree line on the opposite bank side.
export function placement(name, spot, side, depth) {
  const {cast, position} = SCENE_SPOTS.find(s => s.id === spot);
  const heading = Math.atan2(cast.x-position.x, position.z-cast.z);
  const ranges = {
    wood:[1.6,-1.3], shore:[3,-2], ice:[9,-2], fish:[12,-2], loon:[28,-1.8],
    forest:[-15,6], pine:[-11,4], leaves:[-4,-1], wings:[6,4],
    grass:[3,-1], insects:[-6,0], marsh:[5,-1.6]
  };
  const [radius,y] = ranges[name];
  const edge = ['grass','marsh','insects'].includes(name);
  const angle = heading + (edge ? Math.sign(side || 1)*1.3 : side*1.12);
  const r = radius * (.72 + depth*.65);
  return {x:r*Math.sin(angle), y, z:-r*Math.cos(angle), radius:Math.abs(radius)};
}

export function createShorelife(ctx, bus, track, seed) {
  const random = createSeededRandom(seed);
  const bags = new Map();
  const last = [];
  let bank, loading, next, heading;
  function reset() { next = null; }

  function draw(name) {
    let bag = bags.get(name);
    if (!bag) {
      bag = {remaining: [], previous: null};
      bags.set(name, bag);
    }
    if (!bag.remaining.length) bag.remaining = [...cues[name]];
    const options = bag.remaining.filter(cue => cue !== bag.previous);
    const cue = options[Math.floor(random()*options.length)];
    bag.remaining.splice(bag.remaining.indexOf(cue), 1);
    bag.previous = cue;
    return cue;
  }

  function play(name, lane, now, spot) {
    const [offset, duration] = draw(name);
    const source = ctx.createBufferSource();
    source.buffer = bank;
    source.playbackRate.value = .95 + random()*.1;
    const distance = random();
    const side = (random() < .5 ? -1 : 1) * (name === 'wings' ? 1 : random());
    const point = placement(name, spot, side, distance);
    const end = now + duration/source.playbackRate.value;
    const pan = ctx.createPanner();
    pan.panningModel = 'HRTF';
    pan.distanceModel = 'inverse';
    pan.refDistance = point.radius*.8;
    pan.rolloffFactor = .65;
    const destination = name === 'wings' && placement(name, spot, -side, distance);
    for (const [param, axis] of [[pan.positionX,'x'],[pan.positionY,'y'],[pan.positionZ,'z']]) {
      param.setValueAtTime(point[axis], now);
      if (destination) param.linearRampToValueAtTime(destination[axis], end);
    }
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 15500 - 5400*distance - point.radius*215;
    const level = ctx.createGain();
    level.gain.value = (lane ? .112 : .145) * (1-.5*distance);
    source.connect(tone).connect(level).connect(pan).connect(bus);
    track(source, tone, level, pan);
    source.start(now, offset, duration);
    return end-now;
  }

  function update(env, eye, target) {
    const now = ctx.currentTime;
    if (!loading) {
      loading = fetch(publicAssetUrl('mp3','audio','shorelife'))
        .then(response => response.ok ? response.arrayBuffer() : null)
        .then(data => data && ctx.decodeAudioData(data))
        .then(buffer => { bank = buffer; })
        .catch(() => {}); // Base beds remain available without the detail bank.
    }
    if (!bank?.duration || !ctx.createPanner) return;
    if (eye && target && ctx.listener.forwardX) {
      const yaw = Math.atan2(target.x-eye.x, eye.z-target.z);
      if (heading === undefined || Math.abs(yaw-heading) > .001) {
        heading = yaw;
        ctx.listener.forwardX.setTargetAtTime(Math.sin(yaw), now, .04);
        ctx.listener.forwardZ.setTargetAtTime(-Math.cos(yaw), now, .04);
      }
    }
    next ??= [now+1, now+5];
    const lane = next[0] <= next[1] ? 0 : 1;
    if (now < next[lane]) return;
    const choices = Object.entries(habitat(env)[lane]).filter(([,weight]) => weight>0);
    const pool = choices.filter(([name]) => choices.length===1 || name!==last[lane]);
    let ticket = random()*pool.reduce((sum,[,weight]) => sum+weight, 0);
    const [name] = pool.find(([,weight]) => (ticket -= weight) < 0) ?? pool[0];
    last[lane] = name;
    const duration = play(name, lane, now, env.spot);
    next[lane] = now + duration + (lane ? 6+random()*10 : (3+random()*6)*(1-env.wind*.42));
    next[1-lane] = Math.max(next[1-lane], now+duration*.8);
  }
  return {update, reset};
}

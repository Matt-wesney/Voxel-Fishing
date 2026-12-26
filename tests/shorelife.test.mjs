import test from 'node:test';
import assert from 'node:assert/strict';
import {habitat, placement} from '../src/shorelife.js';
import cues from '../src/shorelife-cues.js';
import {SCENE_SPOTS} from '../src/composition.js';

test('shoreline takes have separate offsets and enough alternatives to rotate', () => {
  let end = 0;
  for (const takes of Object.values(cues)) {
    assert.ok(takes.length >= 2);
    for (const [start, length] of takes) {
      assert.ok(start >= end && length > 0);
      end = start + length;
    }
  }
});

for (const {id:spot,cast,position} of SCENE_SPOTS) {
  test(spot + ' places water ahead and trees behind the angler', () => {
    const dot = ({x,z}) => x*(cast.x-position.x)+z*(cast.z-position.z);
    for (const side of [-1,0,1]) {
      assert.ok(dot(placement('fish',spot,side,.5)) > 0);
      assert.ok(dot(placement('pine',spot,side,.5)) < 0);
    }
  });

  test(spot + ' maintains a playable seasonal mix at day, dusk and night', () => {
    for (const season of ['spring','summer','autumn','winter']) {
      for (const night of [0,.5,1]) {
        const lanes = habitat({spot,season,night,wind:.5});
        for (const lane of lanes) {
          assert.ok(Object.values(lane).some(w => w>0));
          for (const name of Object.keys(lane)) {
            assert.ok(cues[name]);
            assert.ok(Number.isFinite(placement(name,spot,.5,.5).x));
          }
        }
        if (season === 'winter') {
          assert.equal(lanes[0].shore+lanes[1].fish+lanes[1].marsh+lanes[1].insects,0);
        } else assert.equal(lanes[0].ice,0);
      }
    }
  });
}

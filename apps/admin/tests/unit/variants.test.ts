import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cleanOptionName, optionKeyOf, optionProblem, optionsFromKeys, parseOptions, variantDescription, variantLabel } from '@flicker/db/variants';
import { proposeGroup, splitName } from '../../src/server/variant-suggestions';

describe('variant option helpers', () => {
  test('option names are tidied and "Color" is written "Colour"', () => {
    assert.equal(cleanOptionName('  color '), 'Colour');
    assert.equal(cleanOptionName('size'), 'Size');
    assert.equal(cleanOptionName('Material'), 'Material');
  });

  test('labels, descriptions and keys follow the option order; keys ignore letter case and spacing', () => {
    const names = ['Colour', 'Size'];
    const o = { Colour: 'Red', Size: 'L' };
    assert.equal(variantLabel(names, o), 'Red / L');
    assert.equal(variantDescription(names, o), 'Colour: Red · Size: L');
    assert.equal(optionKeyOf(names, o), optionKeyOf(names, { Colour: ' red ', Size: 'l' }));
    assert.notEqual(optionKeyOf(names, o), optionKeyOf(names, { Colour: 'Red', Size: 'M' }));
  });

  test('every option needs a value; stored options are read back in order', () => {
    assert.ok(optionProblem(['Colour', 'Size'], { Colour: 'Red', Size: '' }));
    assert.equal(optionProblem(['Colour'], { Colour: 'Red' }), null);
    assert.deepEqual(parseOptions({ Size: 'L', Colour: 'Red', extra: 'x' }, ['Colour', 'Size']), { Colour: 'Red', Size: 'L' });
    assert.deepEqual(parseOptions(null, ['Colour']), { Colour: '' });
  });

  test('CJ variant keys become options: split on "-" when every key has the same parts, with names guessed or given by CJ', () => {
    const two = optionsFromKeys(['Black-S', 'Black-M', 'Red-S']);
    assert.deepEqual(two.names, ['Colour', 'Size']);
    assert.deepEqual(two.values, [['Black', 'S'], ['Black', 'M'], ['Red', 'S']]);
    const given = optionsFromKeys(['Oak-Large', 'Pine-Small'], 'Material-Size');
    assert.deepEqual(given.names, ['Material', 'Size']);
    const one = optionsFromKeys(['Black', 'Red']);
    assert.deepEqual(one.names, ['Colour']);
    const uneven = optionsFromKeys(['Set of 3', 'Set-of-5 pieces-x']);
    assert.equal(uneven.names.length, 1, 'keys that do not split evenly stay whole');
    assert.deepEqual(uneven.values, [['Set of 3'], ['Set-of-5 pieces-x']]);
  });
});

describe('variant grouping proposals', () => {
  test('"Name – key" listings share a base name; the key becomes the option value', () => {
    assert.deepEqual(splitName('Steel Pan – Black'), { base: 'Steel Pan', key: 'Black' });
    assert.deepEqual(splitName('Non-stick Pan'), { base: 'Non-stick Pan', key: null });
    const g = proposeGroup([{ id: 'a', name: 'Steel Pan – Black-28cm' }, { id: 'b', name: 'Steel Pan – Red-24cm' }]);
    assert.equal(g.title, 'Steel Pan');
    assert.deepEqual(g.optionNames, ['Colour', 'Size']);
    assert.deepEqual(g.proposal, [{ productId: 'a', options: { Colour: 'Black', Size: '28cm' } }, { productId: 'b', options: { Colour: 'Red', Size: '24cm' } }]);
  });

  test('listings with the same values are numbered so an admin can tell them apart', () => {
    const g = proposeGroup([{ id: 'a', name: 'Mug – White' }, { id: 'b', name: 'Mug – White' }]);
    const values = g.proposal.map((p) => p.options[g.optionNames[0]]);
    assert.equal(new Set(values).size, 2);
  });
});

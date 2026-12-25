import test from 'node:test';
import assert from 'node:assert/strict';
import { retrieveAssistantKnowledge } from './assistantKnowledge.ts';

test('retrieveAssistantKnowledge prioritizes contact dial-code and few-shot rules for trip posting', () => {
  const chunks = retrieveAssistantKnowledge(
    'Post my trip from Bangkok to Yangon next week, WA 0812345678 and FB link facebook.com/mgmg'
  );
  const ids = chunks.map((c) => c.id);
  assert.ok(ids.includes('contact_dial_codes_ner'));
  assert.ok(ids.includes('trip_posting_fewshot'));
});

test('retrieveAssistantKnowledge retrieves live cargo partner directory for cargo queries', () => {
  const chunks = retrieveAssistantKnowledge('Tell me about Khint Power cargo warehouse in Yangon');
  const ids = chunks.map((c) => c.id);
  assert.ok(ids.includes('cargo_partners_rag'));
  const cargoChunk = chunks.find((c) => c.id === 'cargo_partners_rag');
  assert.ok(cargoChunk?.content.includes('Khint Power'));
  assert.ok(cargoChunk?.content.includes('+959893525826'));
});

test('retrieveAssistantKnowledge retrieves aviation safety rules for Burmese/English restricted queries', () => {
  const chunks = retrieveAssistantKnowledge('ပဝါဘဏ် powerbank နဲ့ ရေမွှေး သယ်လို့ရလား');
  assert.ok(chunks.some((c) => c.id === 'aviation_safety_customs'));
});

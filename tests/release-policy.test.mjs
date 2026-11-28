import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {releaseDecision,assertReleaseMutation} from '../scripts/release-policy.mjs';import {sameWordReport} from '../lib/word-report.ts';
test('Only explicit matching main release commits permit a Vercel deployment',()=>{const data={branch:'main',message:'release: v1.0.0',version:'1.0.0',packageVersion:'1.0.0'};assert.equal(releaseDecision(data),true);for(const change of [{message:'fix vocabulary'},{message:'release: v1.0.1'},{branch:'local/next'},{packageVersion:'0.1.0'},{message:''}])assert.equal(releaseDecision({...data,...change}),false);});
test('Release metadata agrees and live maintenance requires the version flag',()=>{const read=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));const version=read('release.json').version;assert.equal(version,read('package.json').version);assert.throws(()=>assertReleaseMutation([]));assert.throws(()=>assertReleaseMutation(['--release-version=0.1.0']));assert.doesNotThrow(()=>assertReleaseMutation([`--release-version=${version}`]));});
test('Public release metadata agrees with the application release', () => {
  const release = JSON.parse(readFileSync('release.json', 'utf8'));
  const published = JSON.parse(readFileSync('public/release.json', 'utf8'));
  assert.equal(published.version, release.version);
  assert.equal(published.releasedAt, release.releasedAt);
  assert.equal(published.release, `${release.releasedAt}-v${release.version}`);
});
test('Word-report retries must match the original word, revision and every proposed field',()=>{const incoming={wordId:'word1',revision:2,kind:'meaning',note:'typo',suggestion:{term:'book',definition:'书',example:''}};const saved={word_id:'word1',content_revision:2,kind:'meaning',note:'typo',suggestion:{example:'',definition:'书',term:'book',pronunciation:''}};assert.equal(sameWordReport(saved,incoming),true);for(const change of [{wordId:'word2'},{revision:3},{note:'different'},{suggestion:{...incoming.suggestion,definition:'册'}}])assert.equal(sameWordReport(saved,{...incoming,...change}),false);});

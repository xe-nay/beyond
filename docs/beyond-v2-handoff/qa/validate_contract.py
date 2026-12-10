"""Smoke validation of proposed contracts; not a production importer."""
from pathlib import Path
import json, copy
from jsonschema import Draft202012Validator as V, FormatChecker
R=Path(__file__).resolve().parents[1]
def read(p):return json.loads((R/p).read_text())
def validate(s,p): V.check_schema(s); V(s,format_checker=FormatChecker()).validate(p)
def unique(xs): assert len(xs)==len(set(xs)), 'duplicate ID'
def semantic(p):
 unique([e['id'] for e in p['entries']])
 for e in p['entries']:
  if e['type']!='strength': continue
  exs=e['exercises']; ids=[x['id'] for x in exs]; unique(ids); allsets=[]; used=[]
  for x in exs:
   prev=[]
   for s in x['workingSets']:
    assert s['minReps']<=s['maxReps'],'reversed range'
    if s['load']['mode']=='relative':assert s['load']['referenceSetId'] in prev,'invalid load reference'
    prev.append(s['id']); allsets.append(s['id']); allsets.extend(t['id'] for t in s.get('extensions',[]))
  unique(allsets)
  for g in e.get('groups',[]):
   ix=[ids.index(m) for m in g['members']]; assert ix==list(range(ix[0],ix[0]+len(ix))),'noncontiguous group'
   assert all(len(exs[i]['workingSets'])==g['rounds'] for i in ix),'unequal rounds'
   used+=g['members']
  unique(used);unique([g['id'] for g in e.get('groups',[])])
plan=read('fixtures/plan-v2-demo.json'); sch=read('contracts/plan-v2.schema.json'); patch=read('fixtures/patch-demo.json'); ps=read('contracts/patch-v1.schema.json')
validate(sch,plan);semantic(plan);validate(ps,patch);validate(read('contracts/coach-export-v1.schema.json'),read('fixtures/coach-export-demo.json'))
# Example transactional patch preview; rejects stale revision, never writes plan.
def apply(p,patch):
 validate(ps,patch);assert patch['programId']==p['id'] and patch['baseRevision']==p['revision'],'stale or wrong program'; q=copy.deepcopy(p)
 for op in patch['operations']:
  e=next(e for e in q['entries'] if e['id']==op['entryId']);x=next(x for x in e['exercises'] if x['id']==op['exerciseId'])
  if op['operation']=='replaceExercise':x['name']=op['replacement']['name'];x.pop('exerciseId',None);x.pop('setup',None)
  else:
   s=next(s for s in x['workingSets'] if s['id']==op['setId'])
   if op['operation']=='addExtension':s.setdefault('extensions',[]).append(op['extension'])
   elif op['operation']=='removeExtension':s['extensions'].remove(next(z for z in s['extensions'] if z['id']==op['extensionId']));s.pop('extensions',None) if not s['extensions'] else None
   else:assert op['replacement']['id']==s['id'];x['workingSets'][x['workingSets'].index(s)]=op['replacement']
 q['revision']+=1;validate(sch,q);semantic(q);return q
q=apply(plan,patch);assert q['revision']==2 and plan['revision']==1
checks=0
def reject(fn):
 global checks
 try:fn()
 except Exception: checks+=1;return
 raise AssertionError('invalid input accepted')
reject(lambda:apply(q,patch))
for mut in [lambda p:p['entries'].append(p['entries'][0]),lambda p:p['entries'][0]['exercises'][0]['workingSets'][1]['load'].update(referenceSetId='missing'),lambda p:p['entries'][0]['groups'][0].update(rounds=3),lambda p:p['entries'][0]['exercises'][0]['workingSets'][0].update(minReps=49),lambda p:p['entries'][0]['exercises'][0]['workingSets'][0].update(rir=9),lambda p:p['entries'][2]['intervals'].update(workSeconds=60),lambda p:p.update(version=99)]:
 p=copy.deepcopy(plan);mut(p);reject(lambda p=p:(validate(sch,p),semantic(p)))
print(f'PASS: 3 positive schema fixtures, plan semantics, patch preview, {checks} negative cases. Legacy v1 fixture supplied for app regression, not tested by draft validator.')

"""Compiles verified research + the lead's locked build (scripts/core.json) into src/data/build.json."""
import json,re,os,sys
H=os.path.dirname(os.path.abspath(__file__)); R=lambda n:json.load(open(os.path.join(H,'research',n),encoding='utf-8'))
OUT=os.path.join(H,'..','src','data','build.json')
C,G,L=R('campaign.json'),R('gear.json'),R('loot_rules.json'); d=json.load(open(OUT,encoding='utf-8'))
slug=lambda s:re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-')
fix=json.load(open(os.path.join(H,'copy.json'),encoding='utf-8')) if os.path.exists(os.path.join(H,'copy.json')) else {}
wc=lambda s:len(re.findall(r"[^\s]+",s or '')); long=[]
def short(key,s,n):
    s=fix.get(key,s) or ''
    if wc(s)>n: long.append((key,wc(s),s))
    return s
rewards=[];bosses=[]
for a in C['acts']:
    lv={z['zone']:z.get('level') for z in a['zones']}
    find=lambda z:next((lv[k] for k in lv if k and k in (z or '')),None)
    for r in a['rewards']:
        if not r.get('permanent') and r['type'] not in('gem','ascendancy'): continue
        if r['type']=='gem' and not r.get('pick'): continue
        k=f"r{a['act']}-{slug(r['zone'])}-{r['type']}-{slug(r.get('quest') or r['value'])[:24]}"
        x=dict(id=k,act=a['act'],zone=r['zone'],name=r.get('quest') or r.get('source') or r['zone'],how=short(k,r['how'],12),reward=short(k+'.reward',r['value'],8),must=True)
        if r.get('pick'): x['pick']=short(k+'.pick',r['pick'],8)
        if find(r['zone']): x['level']=find(r['zone'])
        rewards.append(x)
    for b in a['bosses']:
        k=f"b{a['act']}-{slug(b['boss'])}"
        if b['confidence'].startswith('unverified'): continue           # generic tips are filler: leave them out
        x=dict(id=k,act=a['act'],zone=b['zone'],name=b['boss'],dodge=short(k+'.dodge',b['dodge_cue'],12),answer=short(k+'.answer',b['do'],12))
        if find(b['zone']): x['level']=find(b['zone'])
        bosses.append(x)
# Trials: the points matter, not the token that opens the door.
for x in rewards:
    if x['id'].startswith('r2-traitor-s-passage-ascendancy'): x.update(name='Trial of the Sekhemas',reward='+2 ascendancy points',level=22)
    if x['id'].startswith('r3-ziggurat-encampment-ascendancy'): x.update(name='Trial of Chaos',reward='+2 ascendancy points',level=38)
rewards+=[dict(id='r7-third-trial',act=7,zone='Endgame',name='Third trial',how='Three-floor Sekhemas, or ten rounds of Chaos',reward='+2 ascendancy points',must=True,level=65),
 dict(id='r7-fourth-trial',act=7,zone='Endgame',name='Fourth trial',how='Four-floor Sekhemas, or beat the Trialmaster',reward='+2 ascendancy points',must=True,level=82)]
# FACT-CHECK corrections (independent check against PoB 1_0 data and poe2db, 22 Dec 2026).
for x in rewards:
    if x['name']=='Sisters of Garukhan shrine': x['level']=30
    if x['name']=='Goddess of Justice statue': x.update(zone='Solitary Confinement',how='Use the statue. You can swap your choice later')
    if x['name']=='The Blind Beast': x['how']='Drink the Sulphite Potion. Sources disagree on the amount'
rewards+=[dict(id='r7-boon-'+i,act=7,zone='Expedition logbooks',name=n,how='Comes from Expedition logbook content',reward=r,must=True,level=80) for i,n,r in (('uhtred',"Uhtred's Boon",'+10 to Spirit'),('vorana',"Vorana's Boon",'+5% to all Elemental Resistances'),('medved',"Medved's Boon",'5% increased maximum Life and Mana'),('olroth',"Olroth's Boon",'+1 Weapon Set Passive Skill Point'))]
FB={'b1-lachlann-of-endless-lament':dict(dodge='Ghostly storm plus chilled ground',answer='Walk out of the storm and off the ice'),
 'b2-azarian-the-forsaken-son':dict(answer='Keep him central and the floor clean'),
 'b2-ekbab-ancient-steed':dict(answer='Sidestep. Iktab fights too, and one death empowers the other'),
 'b2-tor-gul-the-defiler':dict(level=30),
 'b3-mektul-the-forgemaster':dict(answer='Do not drift far or he leaps. Keep damage up'),
 'b3-doryani-royal-thaumaturge':dict(answer='Keep circling. Roll after the wind-up, every phase')}
for x in bosses: x.update(FB.get(x['id'],{}))
gear=[]
# Lead-checked caster bases (names confirmed in PoB 1_0 data). Overrides the research list, which mixed in quarterstaves.
CUR=dict(staff=[(1,'Ashen Staff'),(16,'Pyrophyte Staff')],wand=[(16,'Volatile Wand'),(45,'Searing Wand')],
 sceptre=[(1,'Rattling Sceptre'),(26,'Shrine Sceptre'),(45,'Devotional Sceptre'),(61,'Hallowed Sceptre')],
 focus=[(1,'Twig Focus'),(16,'Engraved Focus'),(33,'Voodoo Focus'),(45,'Runed Focus'),(61,'Oracular Focus')],
 amulet=[(18,'Bloodstone Amulet'),(30,'Solar Amulet')],belt=[(1,'Linen Belt'),(31,'Ornate Belt'),(55,'Utility Belt')],
 ring=[(8,'Ruby Ring'),(12,'Sapphire Ring'),(16,'Topaz Ring'),(32,'Pearl Ring'),(35,'Prismatic Ring')],
 jewels=[(1,'Ruby'),(1,'Sapphire')])
BASES=R('bases.json')
names=dict(wand='Wand',staff='Staff',sceptre='Sceptre',focus='Focus',helmet='Helmet',body='Body armour',gloves='Gloves',boots='Boots',belt='Belt',amulet='Amulet',ring='Rings',jewels='Jewels',charms='Charms')
band=dict(lvl_1_15=1,lvl_16_31=16,lvl_33_45=33,lvl_46_60=46,lvl_61_plus=61)
for s,n in names.items():
    g=G['slots'].get(s) or {}; bases=[]
    if isinstance(g.get('bases'),dict):
        for b,l in band.items():
            for q in g['bases'].get(b,[])[:1]: bases.append(dict(level=l,name=q if isinstance(q,str) else q.get('name') or q.get('base')))
    elif isinstance(g.get('bases'),list): bases=[dict(level=1,name=q if isinstance(q,str) else q['name']) for q in g['bases'][:5]]
    if s in CUR: bases=[dict(level=l,name=q) for l,q in CUR[s]]
    if s in BASES: bases=[dict(level=l,name=q) for l,q in BASES[s]]      # real requirements, read from PoB
    aff=[]
    for a in g.get('affixes',[]):
        if isinstance(a,dict) and a.get('weight'):
            t=a['text']; t=t if isinstance(t,str) else ' and '.join(t); aff.append(dict(text=re.sub(r'\([\d.]+[-—–][\d.]+\)|(?<![\w])\d+(?:\.\d+)?','#',t),weight=a['weight']))
    aff.sort(key=lambda a:-a['weight']); seen=set(); aff=[a for a in aff if not(a['text'] in seen or seen.add(a['text']))][:7]
    un=[dict(name=u['name'],why=short(f"u-{slug(u['name'])}",u['why'],14),tier='early' if 'early' in u['cost'] else 'luxury' if 'lux' in u['cost'] else 'mid') for u in G['uniques'] if s in u['slot'].lower() and 'avoid' not in (u.get('rating') or '').lower() and u['cost']!='-']
    ru=[re.sub(r'^Lesser Desert Rune.*','Desert Rune',re.sub(r'^Lesser\.\.Perfect ','',re.sub(r' \((lvl|ilvl) \d+\)','',r['rune']))) for r in G['runes'] if s in r['socket_in'].lower() or (s in('helmet','gloves','boots','body') and 'armour' in r['socket_in'].lower())][:3]
    if s!='body': ru=[r for r in ru if r!='Rune of the Blossom']
    gear.append(dict(id=s,name=n,bases=bases,affixes=aff,runes=ru,uniques=un))
loot={}
alias=dict(body='body',jewels='jewel',flasks='flask')
for s,v in L['slots'].items():
    for m in v['mods']:
        rx=m['regex'].replace('\\ ',' '); q=[m.get(z) or 0 for z in('good','great','perfect')]
        k=(rx,m['weight'],*q); lab=re.sub(r'\s+',' ',re.sub(r'[+#%]|\bto\b(?= )','',m['pattern'])).strip()
        loot.setdefault(k,dict(slots=[],pattern=rx,label=lab[:1].upper()+lab[1:],weight=m['weight'],good=q[0],great=q[1],perfect=q[2]))['slots'].append(s)
for r in loot.values():                                   # hybrid ranges were read as the ceiling: use the pure rolls
    if 'increased Energy Shield$' in r['pattern'] and r['perfect']<60: r.update(good=43,great=92,perfect=110 if 'body' in r['slots'] else 100)
    if 'to maximum Mana$' in r['pattern'] and r['slots'] in(['wand'],['sceptre']): r.update(good=60,great=120,perfect=164)
    if 'to maximum Mana$' in r['pattern'] and r['slots']==['staff']: r.update(good=120,great=240,perfect=328)
d.update(rewards=rewards,bosses=bosses,gear=gear,loot=list(loot.values()))
core=os.path.join(H,'core.json')
if os.path.exists(core): d.update(json.load(open(core,encoding='utf-8')))
json.dump(d,open(OUT,'w',encoding='utf-8'),indent=1,ensure_ascii=False)
print(len(rewards),'rewards',len(bosses),'bosses',len(gear),'slots',len(d['loot']),'loot rules; too long:',len(long))
if '-v' in sys.argv:
    for x in long: print(json.dumps(x,ensure_ascii=False))
    for g in gear: print(g['id'],[b['name'] for b in g['bases']],[a['text'] for a in g['affixes']][:4],g['runes'],[u['name'] for u in g['uniques']])
for r in d['loot']: re.compile(r['pattern'])

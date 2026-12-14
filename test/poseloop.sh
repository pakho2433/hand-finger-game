cd /workspace/hand-finger-game
python3 - <<'PY'
import json
for line in open('test/pose-photo-results-raw.txt'):
    f,_,rest=line.strip().partition(' ')
    try: v=json.loads(rest)
    except Exception: print(f,rest); continue
    if isinstance(v,str): print(f,v); continue
    print(f.ljust(16),'pose=',str(v['pose']).ljust(8),'matches=',[k for k,x in v['scores'].items() if x])
PY
for p in squat:squat oneleg:one_leg; do f=${p%%:*}; id=${p##*:}; timeout 80 node test/qa_pose.mjs http://localhost:18765/ local2 test/pose/fake_pose_$f.y4m pose-$f $id,$id 26000 2>&1 | grep -E "END|errors"; done

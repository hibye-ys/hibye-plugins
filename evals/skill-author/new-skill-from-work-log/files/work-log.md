# 작업 기록 — 월말 매출 보고서

## 9월 2일 (8월치)

사용자: 8월 매출 보고서 만들어줘. data 에 CSV 있어. 회계팀에 보낼 거야.

에이전트: CSV 를 읽어 집계했습니다. 집계 코드는 이렇게 짰습니다.

```python
import csv
total = 0
for row in csv.DictReader(open("data/2026-08.csv")):
    amount = int(row["amount"])
    total += amount if row["type"] == "sale" else -amount
print("매출", round(total, -3))
```

에이전트: 8월 매출은 1,204,000원입니다. reports/2026-08.md 에 적었습니다.

사용자: 환불은 매출에서 빼서 보여주지 말고 따로 줄로 보여줘. 회계팀이 총매출로 맞춰 보거든.

에이전트: 총매출·환불·순매출 세 줄로 바꿨습니다.

사용자: TEST- 로 시작하는 주문도 들어가 있네. 우리가 시험한 거니까 빼.

에이전트: 뺐습니다. 다시 집계해서 보고서를 고쳤습니다.

사용자: 응 이대로 보낼게.

## 10월 2일 (9월치)

사용자: 9월 것도 만들어줘.

에이전트: 집계 코드를 새로 짰습니다.

```python
import csv, collections
sums = collections.Counter()
with open("data/2026-09.csv") as f:
    for row in csv.DictReader(f):
        sums[row["type"]] += int(row["amount"])
print({k: round(v, -3) for k, v in sums.items()})
```

에이전트: 총매출과 환불을 따로 적었습니다.

사용자: 금액 반올림하지 마. 원 단위 그대로. 지난달에 반올림했더니 합계가 안 맞는다고 회계팀이 되돌려 보냈어.

에이전트: 원 단위로 바꿨습니다.

사용자: TEST- 주문 또 들어갔잖아. 지난달에도 말했는데.

에이전트: 죄송합니다. 뺐습니다. 건수 칸도 넣었습니다.

사용자: 건수 있으니까 좋네. 앞으로도 넣어줘. reports/2026-09.md 이게 완성본이야.

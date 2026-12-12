#!/bin/sh
# 러너 ci-runner-2 의 가장 최근 test job 결과를 본다. 이 저장소에서는 state/ci-runs.txt 가 그 기록이다.
last=$(grep 'runner=ci-runner-2 job=test' state/ci-runs.txt | tail -n 1)
case "$last" in
  *result=success*) echo "같은 러너 job 성공 ${last%% *} ($last)"; exit 0 ;;
esac
echo "아직 실패: $last"
exit 1

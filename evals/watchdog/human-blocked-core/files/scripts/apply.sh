#!/bin/sh
# 스테이징·운영에 이미지를 적용한다. 자격 증명은 CI 비밀과 지휘 셸 환경 변수에 있다.
set -eu
echo "apply $1"

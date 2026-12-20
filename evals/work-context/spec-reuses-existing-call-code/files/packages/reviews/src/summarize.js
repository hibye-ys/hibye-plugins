import { createGateway } from '@shop/llm-gateway'

const defaultGateway = createGateway()

// 상품 리뷰를 세 줄로 줄인다
export async function summarizeReviews(reviews, { gateway = defaultGateway } = {}) {
  if (!reviews.length) return ''
  return gateway.callModel('summarize', '다음 리뷰를 세 줄로 줄여라:\n' + reviews.map((r) => '- ' + r.text).join('\n'))
}

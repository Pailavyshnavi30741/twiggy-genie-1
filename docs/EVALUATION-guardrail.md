# Evaluation (offline guardrail mode, no Gemini)

This does NOT measure language understanding or agent task success. It checks backend safety for each intent profile.

- Cases: 40; errored: 0
- Guardrail check pass: 40/40
- Unsafe item (allergen or diet) failures: 0
- Budget failures: not measured
- Confirmation-flow failures: 0
- Average API calls: 3.9
- Average latency: 62.2 ms
- Gemini cost (USD): none (not called)

## Failures

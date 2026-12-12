<script setup lang="ts">
// 보상: 받지 않은 보상, 이벤트 보상, 미션 보상을 골라 한 번에 받는다.
// League Akari(MIT, Copyright (c) 2026 Hanxven) claim-tools/ClaimTools.vue 이식.
import ClaimList from './ClaimList.vue'
</script>

<template>
  <ClaimList title-key="tk.claim.grants" hint-key="tk.claim.grantsHint" list-action="grants" claim-action="claimGrants" />
  <ClaimList title-key="tk.claim.events" hint-key="tk.claim.eventsHint" list-action="events" claim-action="claimEvents" />
  <ClaimList
    title-key="tk.claim.missions"
    hint-key="tk.claim.missionsHint"
    list-action="missions"
    claim-action="claimMissions"
  />
</template>

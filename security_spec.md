# Security Specification — Investment Lab (Modulo 1)

## 1. Data Invariants
1. **Single-Owner Isolation**: Solo l'account Google verificato `ronco.stefano@gmail.com` (`request.auth.token.email_verified == true && request.auth.token.email == 'ronco.stefano@gmail.com'`) e con `request.auth.uid == userId` può leggere o scrivere qualsiasi documento sotto `/users/{userId}/...`.
2. **Strict Schema & No Shadow Fields**: Ogni scrittura su `settings`, `transactions` e `positionRefs` deve avere esattamente le chiavi previste da `firebase-blueprint.json`. Campi sconosciuti (es. `isAdmin`, `verified`) vengono respinti.
3. **Immutable Ownership & Timestamps**: `ownerId` deve corrispondere a `request.auth.uid` e non può cambiare in `update`. `createdAt` e `updatedAt` devono coincidere con `request.time` alla creazione; in aggiornamento `createdAt` è immutabile e `updatedAt == request.time`.
4. **Numeric & String Bounds**: Quantità > 0, prezzi >= 0, commissioni >= 0, tassi FX > 0, stringhe limitate da `size()` e regex validate per ticker, ISIN e date `YYYY-MM-DD`.
5. **Query Security Enforcement**: Le operazioni `list` su `transactions` e `positionRefs` verificano esplicitamente `resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read on `/users/{uid}/transactions` -> `PERMISSION_DENIED`
2. Authenticated user with different email (`other@gmail.com`) writing to `/users/{otherUid}/transactions/tx1` -> `PERMISSION_DENIED`
3. Authorized email with `email_verified: false` attempting read/write -> `PERMISSION_DENIED`
4. Cross-tenant access (`ronco.stefano@gmail.com` UID != `{userId}` in path) -> `PERMISSION_DENIED`
5. Shadow field injection (`extraField: true`) on `Transaction` create -> `PERMISSION_DENIED`
6. Identity spoofing (`ownerId: "victimUid"`) in `Transaction` payload -> `PERMISSION_DENIED`
7. Oversized `productName` (> 120 chars) or `note` (> 500 chars) -> `PERMISSION_DENIED`
8. Invalid `isin` format (e.g. `"INVALID_ISIN_STRING"`) or negative `quantity` -> `PERMISSION_DENIED`
9. Client-forged `createdAt` / `updatedAt` timestamp != `request.time` -> `PERMISSION_DENIED`
10. Mutating immutable `createdAt`, `ownerId`, `source`, or `suggestionId` on `Transaction` update -> `PERMISSION_DENIED`
11. Document ID poisoning (1.5KB string or invalid characters in `transactionId`) -> `PERMISSION_DENIED`
12. Unconstrained list query or reading `/unknownCollection/doc1` -> `PERMISSION_DENIED`

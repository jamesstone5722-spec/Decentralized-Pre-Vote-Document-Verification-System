(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-ALREADY-VERIFIED u101)
(define-constant ERR-NOT-VERIFIED u102)
(define-constant ERR-TOKEN-TRANSFER-FAILED u103)
(define-constant ERR-MINT-NOT-ALLOWED u104)
(define-constant ERR-BURN-NOT-ALLOWED u105)
(define-constant ERR-INVALID-AMOUNT u106)
(define-constant ERR-VERIFIER-NOT-SET u107)
(define-constant ERR-VERIFIER-ALREADY-SET u108)
(define-constant ERR-USER-BLACKLISTED u109)
(define-constant ERR-TOKEN-LOCKED u110)
(define-constant ERR-INSUFFICIENT-BALANCE u111)
(define-constant ERR-TOKEN-NOT-LOCKED u112)
(define-constant ERR-LOCK-PERIOD-NOT-EXPIRED u113)
(define-constant ERR-LOCK-PERIOD-TOO-SHORT u114)
(define-constant ERR-LOCK-PERIOD-TOO-LONG u115)

(define-fungible-token eligibility-token)

(define-data-var verifier-contract (optional principal) none)
(define-data-var token-locked bool false)
(define-data-var lock-until-block uint u0)
(define-data-var min-lock-period uint u144)
(define-data-var max-lock-period uint u525600)

(define-map user-verification
  principal
  { verified: bool, verified-at: uint, verifier: principal, revoked: bool }
)

(define-map user-blacklist principal bool)

(define-map token-locks
  principal
  { amount: uint, locked-at: uint, unlock-at: uint }
)

(define-read-only (get-token-balance (user principal))
  (ft-get-balance eligibility-token user)
)

(define-read-only (get-total-supply)
  (ft-get-supply eligibility-token)
)

(define-read-only (get-verifier-contract)
  (var-get verifier-contract)
)

(define-read-only (is-verified (user principal))
  (match (map-get? user-verification user)
    entry (and (get verified entry) (not (get revoked entry)))
    false
  )
)

(define-read-only (get-verification-details (user principal))
  (map-get? user-verification user)
)

(define-read-only (is-blacklisted (user principal))
  (default-to false (map-get? user-blacklist user))
)

(define-read-only (get-lock-details (user principal))
  (map-get? token-locks user)
)

(define-read-only (is-token-locked)
  (var-get token-locked)
)

(define-read-only (get-lock-until-block)
  (var-get lock-until-block)
)

(define-public (set-verifier-contract (new-verifier principal))
  (let ((current-verifier (var-get verifier-contract)))
    (asserts! (is-none current-verifier) (err ERR-VERIFIER-ALREADY-SET))
    (asserts! (not (is-eq new-verifier tx-sender)) (err ERR-NOT-AUTHORIZED))
    (var-set verifier-contract (some new-verifier))
    (ok true)
  )
)

(define-public (verify-user (user principal))
  (let (
    (verifier (unwrap! (var-get verifier-contract) (err ERR-VERIFIER-NOT-SET)))
    (existing (map-get? user-verification user))
  )
    (asserts! (is-eq tx-sender verifier) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-blacklisted user)) (err ERR-USER-BLACKLISTED))
    (match existing
      entry (if (get verified entry)
              (err ERR-ALREADY-VERIFIED)
              (begin
                (map-set user-verification user
                  { verified: true, verified-at: block-height, verifier: tx-sender, revoked: false }
                )
                (try! (mint-eligibility user))
                (ok true)
              )
            )
      (begin
        (map-set user-verification user
          { verified: true, verified-at: block-height, verifier: tx-sender, revoked: false }
        )
        (try! (mint-eligibility user))
        (ok true)
      )
    )
  )
)

(define-public (revoke-verification (user principal))
  (let (
    (verifier (unwrap! (var-get verifier-contract) (err ERR-VERIFIER-NOT-SET)))
    (entry (unwrap! (map-get? user-verification user) (err ERR-NOT-VERIFIED)))
  )
    (asserts! (is-eq tx-sender verifier) (err ERR-NOT-AUTHORIZED))
    (asserts! (get verified entry) (err ERR-NOT-VERIFIED))
    (map-set user-verification user
      (merge entry { verified: false, revoked: true })
    )
    (try! (burn-eligibility user))
    (ok true)
  )
)

(define-public (blacklist-user (user principal))
  (let ((verifier (unwrap! (var-get verifier-contract) (err ERR-VERIFIER-NOT-SET))))
    (asserts! (is-eq tx-sender verifier) (err ERR-NOT-AUTHORIZED))
    (map-set user-blacklist user true)
    (try! (revoke-verification user))
    (ok true)
  )
)

(define-public (remove-from-blacklist (user principal))
  (let ((verifier (unwrap! (var-get verifier-contract) (err ERR-VERIFIER-NOT-SET))))
    (asserts! (is-eq tx-sender verifier) (err ERR-NOT-AUTHORIZED))
    (map-delete user-blacklist user)
    (ok true)
  )
)

(define-private (mint-eligibility (user principal))
  (let ((balance (ft-get-balance eligibility-token user)))
    (asserts! (is-eq balance u0) (err ERR-ALREADY-VERIFIED))
    (ft-mint? eligibility-token u1 user)
  )
)

(define-private (burn-eligibility (user principal))
  (let ((balance (ft-get-balance eligibility-token user)))
    (asserts! (> balance u0) (err ERR-INSUFFICIENT-BALANCE))
    (ft-burn? eligibility-token u1 user)
  )
)

(define-public (lock-tokens (amount uint) (lock-period uint))
  (let (
    (user tx-sender)
    (balance (ft-get-balance eligibility-token user))
    (current-lock (map-get? token-locks user))
  )
    (asserts! (not (var-get token-locked)) (err ERR-TOKEN-LOCKED))
    (asserts! (>= lock-period (var-get min-lock-period)) (err ERR-LOCK-PERIOD-TOO-SHORT))
    (asserts! (<= lock-period (var-get max-lock-period)) (err ERR-LOCK-PERIOD-TOO-LONG))
    (asserts! (>= balance amount) (err ERR-INSUFFICIENT-BALANCE))
    (match current-lock
      lock-entry (err ERR-TOKEN-NOT-LOCKED)
      (begin
        (map-set token-locks user
          { amount: amount, locked-at: block-height, unlock-at: (+ block-height lock-period) }
        )
        (ok true)
      )
    )
  )
)

(define-public (unlock-tokens)
  (let (
    (user tx-sender)
    (lock-entry (unwrap! (map-get? token-locks user) (err ERR-TOKEN-NOT-LOCKED)))
  )
    (asserts! (>= block-height (get unlock-at lock-entry)) (err ERR-LOCK-PERIOD-NOT-EXPIRED))
    (map-delete token-locks user)
    (ok true)
  )
)

(define-public (admin-lock-token-system (until-block uint))
  (let ((verifier (unwrap! (var-get verifier-contract) (err ERR-VERIFIER-NOT-SET))))
    (asserts! (is-eq tx-sender verifier) (err ERR-NOT-AUTHORIZED))
    (asserts! (> until-block block-height) (err ERR-INVALID-AMOUNT))
    (var-set token-locked true)
    (var-set lock-until-block until-block)
    (ok true)
  )
)

(define-public (admin-unlock-token-system)
  (let ((verifier (unwrap! (var-get verifier-contract) (err ERR-VERIFIER-NOT-SET))))
    (asserts! (is-eq tx-sender verifier) (err ERR-NOT-AUTHORIZED))
    (var-set token-locked false)
    (var-set lock-until-block u0)
    (ok true)
  )
)

(define-public (transfer (amount uint) (sender principal) (recipient principal))
  (let ((sender-balance (ft-get-balance eligibility-token sender)))
    (asserts! (not (var-get token-locked)) (err ERR-TOKEN-LOCKED))
    (asserts! (is-verified sender) (err ERR-NOT-VERIFIED))
    (asserts! (is-verified recipient) (err ERR-NOT-VERIFIED))
    (asserts! (>= sender-balance amount) (err ERR-INSUFFICIENT-BALANCE))
    (asserts! (not (is-blacklisted sender)) (err ERR-USER-BLACKLISTED))
    (asserts! (not (is-blacklisted recipient)) (err ERR-USER-BLACKLISTED))
    (match (map-get? token-locks sender)
      lock-entry (err ERR-TOKEN-LOCKED)
      (ft-transfer? eligibility-token amount sender recipient)
    )
  )
)
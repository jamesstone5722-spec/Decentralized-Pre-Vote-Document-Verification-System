(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-PROPOSAL-ID u101)
(define-constant ERR-INVALID-CHOICE u102)
(define-constant ERR-PROPOSAL-NOT-ACTIVE u103)
(define-constant ERR-ALREADY-VOTED u104)
(define-constant ERR-NO-ELIGIBILITY u105)
(define-constant ERR-INVALID-VOTE_WEIGHT u106)
(define-constant ERR-PROPOSAL-EXPIRED u107)
(define-constant ERR-INVALID-START_TIME u108)
(define-constant ERR-INVALID-END_TIME u109)
(define-constant ERR-INVALID-OPTIONS u110)
(define-constant ERR-VOTE-NOT-ALLOWED u111)
(define-constant ERR-INVALID-QUORUM u112)
(define-constant ERR-QUORUM-NOT-MET u113)
(define-constant ERR-INVALID-DELEGATE u114)
(define-constant ERR-DELEGATION-EXPIRED u115)
(define-constant ERR-INVALID-VOTE_TYPE u116)
(define-constant ERR-MAX-PROPOSALS_EXCEEDED u117)
(define-constant ERR-INVALID-DEADLINE u118)
(define-constant ERR-INVALID-THRESHOLD u119)
(define-constant ERR-INVALID_STATUS u120)

(define-trait eligibility-trait
  (
    (has-eligibility (principal) (response bool uint))
    (get-vote-weight (principal) (response uint uint))
  )
)

(define-trait proposal-trait
  (
    (get-proposal (uint)
      (response {
        active: bool,
        start: uint,
        end: uint,
        options: (list 10 uint),
        quorum: uint,
        total-eligible: uint
      } uint)
    )
    (is-proposal-active (uint) (response bool uint))
  )
)

(define-data-var eligibility-contract principal 'SP000000000000000000002Q6VF78)
(define-data-var proposal-contract principal 'SP000000000000000000002Q6VF78)
(define-data-var max-proposals uint u1000)
(define-data-var vote-fee uint u10)
(define-data-var admin principal tx-sender)

(define-map votes
  { proposal-id: uint, voter: principal }
  { choice: uint, weight: uint, timestamp: uint }
)

(define-map vote-counts
  { proposal-id: uint, choice: uint }
  uint
)

(define-map delegations
  { delegator: principal, proposal-id: uint }
  { delegate: principal, expiry: uint }
)

(define-map proposal-status
  uint
  { voted: uint, passed: bool }
)

(define-read-only (get-vote (proposal-id uint) (voter principal))
  (map-get? votes { proposal-id: proposal-id, voter: voter })
)

(define-read-only (get-vote-count (proposal-id uint) (choice uint))
  (default-to u0 (map-get? vote-counts { proposal-id: proposal-id, choice: choice }))
)

(define-read-only (has-voted (proposal-id uint) (voter principal))
  (is-some (get-vote proposal-id voter))
)

(define-read-only (get-delegation (delegator principal) (proposal-id uint))
  (map-get? delegations { delegator: delegator, proposal-id: proposal-id })
)

(define-read-only (get-proposal-status (proposal-id uint))
  (map-get? proposal-status proposal-id)
)

(define-private (validate-proposal-id (id uint))
  (if (> id u0)
    (ok true)
    (err ERR-INVALID-PROPOSAL-ID)
  )
)

(define-private (validate-choice (choice uint) (options (list 10 uint)))
  (if (is-some (index-of options choice))
    (ok true)
    (err ERR-INVALID-CHOICE)
  )
)

(define-private (validate-eligibility (voter principal))
  (contract-call? .eligibility-trait has-eligibility voter)
)

(define-private (validate-proposal-active (proposal-id uint))
  (contract-call? .proposal-trait is-proposal-active proposal-id)
)

(define-private (validate-not-voted (proposal-id uint) (voter principal))
  (if (has-voted proposal-id voter)
    (err ERR-ALREADY-VOTED)
    (ok true)
  )
)

(define-private (validate-weight (weight uint))
  (if (> weight u0)
    (ok true)
    (err ERR-INVALID-VOTE_WEIGHT)
  )
)

(define-private (validate-quorum (proposal-id uint) (voted uint) (quorum uint) (total uint))
  (if (>= voted (/ (* quorum total) u100))
    (ok true)
    (err ERR_QUORUM-NOT-MET)
  )
)

(define-private (validate-delegate (delegate principal))
  (if (not (is-eq delegate tx-sender))
    (ok true)
    (err ERR-INVALID_DELEGATE)
  )
)

(define-private (validate-expiry (expiry uint))
  (if (> expiry block-height)
    (ok true)
    (err ERR_DELEGATION-EXPIRED)
  )
)

(define-public (set-eligibility-contract (new-contract principal))
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
    (var-set eligibility-contract new-contract)
    (ok true)
  )
)

(define-public (set-proposal-contract (new-contract principal))
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
    (var-set proposal-contract new-contract)
    (ok true)
  )
)

(define-public (set-max-proposals (new-max uint))
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
    (asserts! (> new-max u0) (err ERR_INVALID_THRESHOLD))
    (var-set max-proposals new-max)
    (ok true)
  )
)

(define-public (set-vote-fee (new-fee uint))
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
    (var-set vote-fee new-fee)
    (ok true)
  )
)

(define-public (cast-vote (proposal-id uint) (choice uint))
  (let (
    (proposal (unwrap! (contract-call? .proposal-trait get-proposal proposal-id) (err ERR_INVALID_PROPOSAL_ID)))
    (eligible (unwrap! (validate-eligibility tx-sender) (err ERR_NO_ELIGIBILITY)))
    (weight (unwrap! (contract-call? .eligibility-trait get-vote-weight tx-sender) (err ERR_INVALID_VOTE_WEIGHT)))
  )
    (try! (validate-proposal-id proposal-id))
    (try! (validate-choice choice (get options proposal)))
    (try! (validate-proposal-active proposal-id))
    (try! (validate-not-voted proposal-id tx-sender))
    (try! (validate-weight weight))
    (asserts! (get active proposal) (err ERR_PROPOSAL_NOT_ACTIVE))
    (asserts! (<= block-height (get end proposal)) (err ERR_PROPOSAL_EXPIRED))
    (try! (stx-transfer? (var-get vote-fee) tx-sender (var-get admin)))
    (map-set votes { proposal-id: proposal-id, voter: tx-sender }
      { choice: choice, weight: weight, timestamp: block-height }
    )
    (map-set vote-counts { proposal-id: proposal-id, choice: choice }
      (+ (get-vote-count proposal-id choice) weight)
    )
    (let ((current-status (default-to { voted: u0, passed: false } (get-proposal-status proposal-id))))
      (map-set proposal-status proposal-id
        { voted: (+ (get voted current-status) weight), passed: (get passed current-status) }
      )
    )
    (print { event: "vote-cast", proposal-id: proposal-id, voter: tx-sender, choice: choice })
    (ok true)
  )
)

(define-public (delegate-vote (proposal-id uint) (delegate principal) (expiry uint))
  (begin
    (try! (validate-proposal-id proposal-id))
    (try! (validate-delegate delegate))
    (try! (validate-expiry expiry))
    (try! (validate-not-voted proposal-id tx-sender))
    (map-set delegations { delegator: tx-sender, proposal-id: proposal-id }
      { delegate: delegate, expiry: expiry }
    )
    (print { event: "vote-delegated", proposal-id: proposal-id, delegator: tx-sender, delegate: delegate })
    (ok true)
  )
)

(define-public (cast-delegated-vote (proposal-id uint) (choice uint) (delegator principal))
  (let (
    (delegation (unwrap! (get-delegation delegator proposal-id) (err ERR_INVALID_DELEGATE)))
    (proposal (unwrap! (contract-call? .proposal-trait get-proposal proposal-id) (err ERR_INVALID_PROPOSAL_ID)))
    (eligible (unwrap! (validate-eligibility delegator) (err ERR_NO_ELIGIBILITY)))
    (weight (unwrap! (contract-call? .eligibility-trait get-vote-weight delegator) (err ERR_INVALID_VOTE_WEIGHT)))
  )
    (asserts! (is-eq (get delegate delegation) tx-sender) (err ERR_NOT_AUTHORIZED))
    (try! (validate-expiry (get expiry delegation)))
    (try! (validate-choice choice (get options proposal)))
    (try! (validate-proposal-active proposal-id))
    (try! (validate-not-voted proposal-id delegator))
    (try! (validate-weight weight))
    (asserts! (get active proposal) (err ERR_PROPOSAL_NOT_ACTIVE))
    (asserts! (<= block-height (get end proposal)) (err ERR_PROPOSAL_EXPIRED))
    (try! (stx-transfer? (var-get vote-fee) tx-sender (var-get admin)))
    (map-set votes { proposal-id: proposal-id, voter: delegator }
      { choice: choice, weight: weight, timestamp: block-height }
    )
    (map-set vote-counts { proposal-id: proposal-id, choice: choice }
      (+ (get-vote-count proposal-id choice) weight)
    )
    (let ((current-status (default-to { voted: u0, passed: false } (get-proposal-status proposal-id))))
      (map-set proposal-status proposal-id
        { voted: (+ (get voted current-status) weight), passed: (get passed current-status) }
      )
    )
    (print { event: "delegated-vote-cast", proposal-id: proposal-id, delegator: delegator, choice: choice })
    (ok true)
  )
)

(define-public (tally-proposal (proposal-id uint))
  (let (
    (proposal (unwrap! (contract-call? .proposal-trait get-proposal proposal-id) (err ERR_INVALID_PROPOSAL_ID)))
    (current-status (unwrap! (get-proposal-status proposal-id) (err ERR_INVALID_STATUS)))
  )
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR_NOT_AUTHORIZED))
    (asserts! (> block-height (get end proposal)) (err ERR_PROPOSAL_NOT_ACTIVE))
    (try! (validate-quorum proposal-id (get voted current-status) (get quorum proposal) (get total-eligible proposal)))
    (let ((max-choice (fold find-max-choice (get options proposal) { max: u0, choice: u0 })))
      (map-set proposal-status proposal-id
        { voted: (get voted current-status), passed: true }
      )
      (print { event: "proposal-tallied", proposal-id: proposal-id, winning-choice: (get choice max-choice) })
      (ok (get choice max-choice))
    )
  )
)

(define-private (find-max-choice (choice uint) (acc { max: uint, choice: uint }))
  (let ((count (get-vote-count (get proposal-id acc) choice)))
    (if (> count (get max acc))
      { max: count, choice: choice }
      acc
    )
  )
)
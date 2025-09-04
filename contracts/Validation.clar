;; Validation Contract for Decentralized Crisis Reporting Network
;; This contract manages the validation process for crisis reports.
;; Validators stake tokens (via Staking contract) to vote on report accuracy.
;; Requires consensus (quorum) to verify or reject reports.
;; Integrates with ReportSubmission for report details, RewardPool for rewards,
;; Staking for validator status and slashing, and DisputeResolution for disputes.

;; Constants
(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-REPORT-NOT-FOUND u101)
(define-constant ERR-ALREADY-VOTED u102)
(define-constant ERR-VOTING-CLOSED u103)
(define-constant ERR-INSUFFICIENT-QUORUM u104)
(define-constant ERR-INVALID-VOTE u105)
(define-constant ERR-NOT-STAKED-VALIDATOR u106)
(define-constant ERR-VOTING-PERIOD-EXPIRED u107)
(define-constant ERR-DISPUTE-ALREADY-FILED u108)
(define-constant ERR-INVALID-STATUS u109)
(define-constant ERR-PAUSED u110)

(define-constant VOTE-YES u1)
(define-constant VOTE-NO u2)
(define-constant VOTE-ABSTAIN u3)

(define-constant QUORUM-PERCENT u66) ;; 66% for consensus
(define-constant VOTING-PERIOD u144) ;; ~24 hours in blocks (assuming 10-min blocks)
(define-constant MIN-STAKE-REQUIRED u1000000) ;; Minimum stake to vote (in micro-tokens)

;; Data Variables
(define-data-var contract-owner principal tx-sender)
(define-data-var paused bool false)
(define-data-var total-validators uint u0)
(define-data-var quorum-threshold uint QUORUM-PERCENT)

;; Data Maps
(define-map reports-validation
  { report-id: uint }
  {
    status: uint, ;; 0: Pending, 1: Verified, 2: Rejected, 3: Disputed
    start-block: uint,
    end-block: uint,
    yes-votes: uint,
    no-votes: uint,
    abstain-votes: uint,
    total-votes: uint,
    total-stake-voted: uint
  }
)

(define-map validator-votes
  { report-id: uint, validator: principal }
  { vote: uint, stake-amount: uint }
)

(define-map validator-stats
  { validator: principal }
  {
    total-votes: uint,
    correct-votes: uint,
    slashed-amount: uint,
    reputation: uint ;; 100 base, increases/decreases based on accuracy
  }
)

;; Private Functions
(define-private (is-validator (account principal))
  ;; Mock integration with Staking contract: Assume a call to check if staked
  ;; In real: (contract-call? .staking is-staked-validator account)
  (is-some (map-get? validator-stats {validator: account}))
)

(define-private (get-stake-amount (account principal))
  ;; Mock integration: Get stake from Staking
  ;; In real: (contract-call? .staking get-stake account)
  (default-to u0 (get stake-amount (map-get? validator-stats {validator: account})))
)

(define-private (slash-validator (account principal) (amount uint))
  ;; Mock integration: Call Staking to slash
  ;; In real: (contract-call? .staking slash account amount)
  (let ((current-stats (unwrap! (map-get? validator-stats {validator: account}) (err ERR-NOT-AUTHORIZED))))
    (map-set validator-stats
      {validator: account}
      (merge current-stats {slashed-amount: (+ (get slashed-amount current-stats) amount)}))
    (ok true)
  )
)

(define-private (update-reputation (account principal) (correct bool))
  (let ((current-stats (unwrap! (map-get? validator-stats {validator: account}) (err ERR-NOT-AUTHORIZED))))
    (map-set validator-stats
      {validator: account}
      (merge current-stats {
        total-votes: (+ (get total-votes current-stats) u1),
        correct-votes: (if correct (+ (get correct-votes current-stats) u1) (get correct-votes current-stats)),
        reputation: (if correct (+ (get reputation current-stats) u1) (- (get reputation current-stats) u1))
      }))
    (ok true)
  )
)

(define-private (finalize-report (report-id uint) (new-status uint))
  (let ((validation (unwrap! (map-get? reports-validation {report-id: report-id}) (err ERR-REPORT-NOT-FOUND))))
    (map-set reports-validation
      {report-id: report-id}
      (merge validation {status: new-status}))
    ;; Trigger rewards or disputes
    (if (is-eq new-status u1)
      (begin
        ;; Call RewardPool to reward reporter and validators
        (print {event: "report-verified", report-id: report-id})
      )
      (if (is-eq new-status u2)
        (print {event: "report-rejected", report-id: report-id})
        (print {event: "report-disputed", report-id: report-id})))
    (ok true)
  )
)

(define-private (check-quorum (validation {yes-votes: uint, no-votes: uint, abstain-votes: uint, total-votes: uint, total-stake-voted: uint}))
  (let ((total-effective-votes (- (get total-votes validation) (get abstain-votes validation)))
        (yes-percent (if (> total-effective-votes u0) (/ (* (get yes-votes validation) u100) total-effective-votes) u0))
        (no-percent (if (> total-effective-votes u0) (/ (* (get no-votes validation) u100) total-effective-votes) u0)))
    (if (>= yes-percent (var-get quorum-threshold))
      u1 ;; Verified
      (if (>= no-percent (var-get quorum-threshold))
        u2 ;; Rejected
        u0 ;; Still pending
      )
    )
  )
)

;; Public Functions
(define-public (initiate-validation (report-id uint))
  (let ((current-block block-height))
    (if (is-some (map-get? reports-validation {report-id: report-id}))
      (err ERR-ALREADY-VOTED) ;; Already initiated
      (begin
        (map-set reports-validation
          {report-id: report-id}
          {
            status: u0,
            start-block: current-block,
            end-block: (+ current-block VOTING-PERIOD),
            yes-votes: u0,
            no-votes: u0,
            abstain-votes: u0,
            total-votes: u0,
            total-stake-voted: u0
          })
        (print {event: "validation-initiated", report-id: report-id})
        (ok true)
      )
    )
  )
)

(define-public (vote-on-report (report-id uint) (vote uint))
  (let ((validation (unwrap! (map-get? reports-validation {report-id: report-id}) (err ERR-REPORT-NOT-FOUND)))
        (voter tx-sender)
        (stake (get-stake-amount voter)))
    (if (var-get paused) (err ERR-PAUSED) (ok true))
    (asserts! (is-validator voter) (err ERR-NOT-STAKED-VALIDATOR))
    (asserts! (>= stake MIN-STAKE-REQUIRED) (err ERR-NOT-STAKED-VALIDATOR))
    (asserts! (or (is-eq vote VOTE-YES) (is-eq vote VOTE-NO) (is-eq vote VOTE-ABSTAIN)) (err ERR-INVALID-VOTE))
    (asserts! (is-none (map-get? validator-votes {report-id: report-id, validator: voter})) (err ERR-ALREADY-VOTED))
    (asserts! (< block-height (get end-block validation)) (err ERR-VOTING-PERIOD-EXPIRED))
    (map-set validator-votes
      {report-id: report-id, validator: voter}
      {vote: vote, stake-amount: stake})
    (map-set reports-validation
      {report-id: report-id}
      (merge validation {
        yes-votes: (if (is-eq vote VOTE-YES) (+ (get yes-votes validation) u1) (get yes-votes validation)),
        no-votes: (if (is-eq vote VOTE-NO) (+ (get no-votes validation) u1) (get no-votes validation)),
        abstain-votes: (if (is-eq vote VOTE-ABSTAIN) (+ (get abstain-votes validation) u1) (get abstain-votes validation)),
        total-votes: (+ (get total-votes validation) u1),
        total-stake-voted: (+ (get total-stake-voted validation) stake)
      }))
    (print {event: "vote-cast", report-id: report-id, voter: voter, vote: vote})
    (ok true)
  )
)

(define-public (finalize-validation (report-id uint))
  (let ((validation (unwrap! (map-get? reports-validation {report-id: report-id}) (err ERR-REPORT-NOT-FOUND))))
    (asserts! (>= block-height (get end-block validation)) (err ERR-VOTING-CLOSED))
    (let ((new-status (check-quorum validation)))
      (asserts! (> new-status u0) (err ERR-INSUFFICIENT-QUORUM))
      (finalize-report report-id new-status)
      ;; Update reputations and slash if necessary
      ;; For simplicity, assume majority is correct; slash minorities
      (if (is-eq new-status u1)
        (fold slash-minority-no-votes (keys validator-votes report-id) (ok true))
        (if (is-eq new-status u2)
          (fold slash-minority-yes-votes (keys validator-votes report-id) (ok true))
          (ok true)))
      (ok new-status)
    )
  )
)

;; Helper fold functions for slashing (pseudo-code, adapt as needed)
(define-private (slash-minority-no-votes (entry {report-id: uint, validator: principal}) (prev (response bool uint)))
  (let ((vote-info (unwrap! (map-get? validator-votes entry) prev)))
    (if (is-eq (get vote VOTE-NO) vote-info)
      (slash-validator (get validator entry) (/ (get stake-amount vote-info) u10)) ;; 10% slash
      (update-reputation (get validator entry) true))
    prev
  )
)

(define-private (slash-minority-yes-votes (entry {report-id: uint, validator: principal}) (prev (response bool uint)))
  (let ((vote-info (unwrap! (map-get? validator-votes entry) prev)))
    (if (is-eq (get vote VOTE-YES) vote-info)
      (slash-validator (get validator entry) (/ (get stake-amount vote-info) u10))
      (update-reputation (get validator entry) true))
    prev
  )
)

(define-public (file-dispute (report-id uint) (reason (string-utf8 256)))
  (let ((validation (unwrap! (map-get? reports-validation {report-id: report-id}) (err ERR-REPORT-NOT-FOUND))))
    (asserts! (or (is-eq (get status validation) u1) (is-eq (get status validation) u2)) (err ERR-INVALID-STATUS))
    (asserts! (is-none (map-get? disputes {report-id: report-id})) (err ERR-DISPUTE-ALREADY-FILED)) ;; Assume disputes map in DisputeResolution
    ;; Call DisputeResolution to initiate
    (print {event: "dispute-filed", report-id: report-id, filer: tx-sender, reason: reason})
    (ok true)
  )
)

(define-public (register-validator)
  (let ((caller tx-sender))
    (if (is-some (map-get? validator-stats {validator: caller}))
      (err ERR-ALREADY-VOTED) ;; Already registered
      (begin
        (map-set validator-stats
          {validator: caller}
          {total-votes: u0, correct-votes: u0, slashed-amount: u0, reputation: u100})
        (var-set total-validators (+ (var-get total-validators) u1))
        (ok true)
      )
    )
  )
)

(define-public (pause-contract)
  (begin
    (asserts! (is-eq tx-sender (var-get contract-owner)) (err ERR-NOT-AUTHORIZED))
    (var-set paused true)
    (ok true)
  )
)

(define-public (unpause-contract)
  (begin
    (asserts! (is-eq tx-sender (var-get contract-owner)) (err ERR-NOT-AUTHORIZED))
    (var-set paused false)
    (ok true)
  )
)

(define-public (set-quorum-threshold (new-threshold uint))
  (begin
    (asserts! (is-eq tx-sender (var-get contract-owner)) (err ERR-NOT-AUTHORIZED))
    (asserts! (and (> new-threshold u50) (<= new-threshold u100)) (err ERR-INVALID-VOTE))
    (var-set quorum-threshold new-threshold)
    (ok true)
  )
)

;; Read-Only Functions
(define-read-only (get-validation-status (report-id uint))
  (map-get? reports-validation {report-id: report-id})
)

(define-read-only (get-validator-vote (report-id uint) (validator principal))
  (map-get? validator-votes {report-id: report-id, validator: validator})
)

(define-read-only (get-validator-stats (validator principal))
  (map-get? validator-stats {validator: validator})
)

(define-read-only (is-contract-paused)
  (var-get paused)
)

(define-read-only (get-quorum-threshold)
  (var-get quorum-threshold)
)
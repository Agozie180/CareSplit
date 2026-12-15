use super::*;
use soroban_sdk::{
    testutils::{Address as _, Events, Ledger},
    vec,
};
struct F {
    e: Env,
    id: Address,
    t: Address,
    o: Address,
    c: Address,
    a: Address,
    b: Address,
}
impl F {
    fn new() -> Self {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().with_mut(|l| l.timestamp = 100);
        let o = Address::generate(&e);
        let c = Address::generate(&e);
        let a = Address::generate(&e);
        let b = Address::generate(&e);
        let admin = Address::generate(&e);
        let t = e.register_stellar_asset_contract_v2(admin).address();
        token::StellarAssetClient::new(&e, &t).mint(&a, &1000);
        token::StellarAssetClient::new(&e, &t).mint(&b, &1000);
        let id = e.register(CareSplit, (t.clone(),));
        Self {
            e,
            id,
            t,
            o,
            c,
            a,
            b,
        }
    }
    fn cl(&self) -> CareSplitClient<'_> {
        CareSplitClient::new(&self.e, &self.id)
    }
    fn item(&self, amount: i128, due: u64) -> Instalment {
        Instalment {
            amount,
            due,
            label: String::from_str(&self.e, "Deposit"),
            funded: 0,
            clinic_ok: false,
            organiser_ok: false,
            released: false,
        }
    }
    fn create(&self) -> u64 {
        self.cl().create(
            &self.o,
            &self.c,
            &600,
            &vec![
                &self.e,
                self.item(150, 200),
                self.item(150, 300),
                self.item(150, 400),
                self.item(150, 500),
            ],
            &BytesN::from_array(&self.e, &[1; 32]),
            &600,
        )
    }
    fn active(&self) -> u64 {
        let n = self.create();
        self.cl().accept(&n, &self.c, &true);
        n
    }
    fn fund(&self, n: u64) {
        self.cl().contribute(&n, &0, &self.a, &60);
        self.cl().contribute(&n, &0, &self.b, &90);
    }
    fn approved(&self, n: u64) {
        self.cl().confirm(&n, &self.cl().plan(&n).current, &self.c);
        self.cl().approve(&n, &self.cl().plan(&n).current, &self.o);
    }
    fn balance(&self, a: &Address) -> i128 {
        token::Client::new(&self.e, &self.t).balance(a)
    }
}
#[test]
fn validates_sum() {
    let f = F::new();
    assert_eq!(
        f.cl().try_create(
            &f.o,
            &f.c,
            &151,
            &vec![&f.e, f.item(150, 200)],
            &BytesN::from_array(&f.e, &[0; 32]),
            &600
        ),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::Invalid as u32
        )))
    );
}
#[test]
fn invalid_schedules() {
    let f = F::new();
    for item in [
        f.item(0, 200),
        f.item(-1, 200),
        f.item(150, 100),
        f.item(150, 601),
    ] {
        assert!(f
            .cl()
            .try_create(
                &f.o,
                &f.c,
                &item.amount,
                &vec![&f.e, item.clone()],
                &BytesN::from_array(&f.e, &[0; 32]),
                &600
            )
            .is_err());
    }
}
#[test]
fn preacceptance_blocked() {
    let f = F::new();
    let n = f.create();
    assert_eq!(
        f.cl().try_contribute(&n, &0, &f.a, &1),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NotAccepted as u32
        )))
    );
}
#[test]
fn wrong_clinic_blocked() {
    let f = F::new();
    let n = f.create();
    assert_eq!(
        f.cl().try_accept(&n, &f.a, &true),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::WrongActor as u32
        )))
    );
}
#[test]
fn clinic_rejection_terminal() {
    let f = F::new();
    let n = f.create();
    f.cl().accept(&n, &f.c, &false);
    assert_eq!(f.cl().plan(&n).state, State::Cancelled);
    assert!(f.cl().try_accept(&n, &f.c, &true).is_err());
}
#[test]
fn partial_accumulates_exactly() {
    let f = F::new();
    let n = f.active();
    f.cl().contribute(&n, &0, &f.a, &40);
    f.cl().contribute(&n, &0, &f.a, &20);
    assert_eq!(f.cl().contribution(&n, &0, &f.a), 60);
    assert_eq!(f.balance(&f.id), 60);
    assert_eq!(f.cl().stage(&n, &0), Stage::Funding);
}
#[test]
fn rejects_zero_and_overpay() {
    let f = F::new();
    let n = f.active();
    assert_eq!(
        f.cl().try_contribute(&n, &0, &f.a, &0),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::Invalid as u32
        )))
    );
    assert_eq!(
        f.cl().try_contribute(&n, &0, &f.a, &151),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::Overpay as u32
        )))
    );
    assert_eq!(f.balance(&f.a), 1000);
}
#[test]
fn current_only() {
    let f = F::new();
    let n = f.active();
    assert_eq!(
        f.cl().try_contribute(&n, &1, &f.a, &10),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NotCurrent as u32
        )))
    );
}
#[test]
fn unfunded_cannot_release() {
    let f = F::new();
    let n = f.active();
    f.approved(n);
    assert_eq!(
        f.cl().try_release(&n, &f.cl().plan(&n).current),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::Unfunded as u32
        )))
    );
}
#[test]
fn clinic_only_cannot_release() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.cl().confirm(&n, &f.cl().plan(&n).current, &f.c);
    assert_eq!(
        f.cl().try_release(&n, &f.cl().plan(&n).current),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::MissingApproval as u32
        )))
    );
}
#[test]
fn organiser_only_cannot_release() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.cl().approve(&n, &f.cl().plan(&n).current, &f.o);
    assert_eq!(
        f.cl().try_release(&n, &f.cl().plan(&n).current),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::MissingApproval as u32
        )))
    );
}
#[test]
fn exact_release_and_advance() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    assert_eq!(f.cl().stage(&n, &0), Stage::Funded);
    f.approved(n);
    f.cl().release(&n, &f.cl().plan(&n).current);
    assert_eq!(f.balance(&f.c), 150);
    assert_eq!(f.balance(&f.id), 0);
    assert_eq!(f.cl().plan(&n).current, 1);
    assert_eq!(f.cl().stage(&n, &0), Stage::Released);
}
#[test]
fn no_double_release() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.approved(n);
    f.cl().release(&n, &f.cl().plan(&n).current);
    assert!(f.cl().try_release(&n, &f.cl().plan(&n).current).is_err());
    assert_eq!(f.balance(&f.c), 150);
    assert!(f.cl().try_contribute(&n, &0, &f.a, &1).is_err());
}
#[test]
fn cancellation_stops_actions() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.approved(n);
    f.cl().cancel(&n, &f.o);
    assert!(f.cl().try_contribute(&n, &0, &f.a, &1).is_err());
    assert!(f.cl().try_release(&n, &f.cl().plan(&n).current).is_err());
    assert!(f
        .cl()
        .try_confirm(&n, &f.cl().plan(&n).current, &f.c)
        .is_err());
    assert!(f
        .cl()
        .try_approve(&n, &f.cl().plan(&n).current, &f.o)
        .is_err());
    assert!(f
        .cl()
        .try_propose_topup(&n, &f.c, &f.item(10, 550))
        .is_err());
}
#[test]
fn exact_one_time_refunds() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.cl().cancel(&n, &f.o);
    assert_eq!(f.cl().refundable(&n, &f.a), 60);
    assert_eq!(f.cl().refund(&n, &f.a), 60);
    assert_eq!(f.cl().refundable(&n, &f.a), 0);
    assert_eq!(
        f.cl().try_refund(&n, &f.a),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NothingToRefund as u32
        )))
    );
    assert_eq!(f.cl().refund(&n, &f.b), 90);
    assert_eq!(f.balance(&f.a), 1000);
    assert_eq!(f.balance(&f.b), 1000);
    assert_eq!(f.balance(&f.id), 0);
}
#[test]
fn others_have_no_refund() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.cl().cancel(&n, &f.o);
    assert_eq!(
        f.cl().try_refund(&n, &f.c),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NothingToRefund as u32
        )))
    );
}
#[test]
fn refund_requires_owners_auth() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.cl().cancel(&n, &f.o);
    f.e.mock_auths(&[]);
    assert!(f.cl().try_refund(&n, &f.a).is_err());
    assert_eq!(f.balance(&f.a), 940);
}
#[test]
fn released_never_refundable() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.approved(n);
    f.cl().release(&n, &f.cl().plan(&n).current);
    f.cl().contribute(&n, &1, &f.a, &25);
    f.cl().cancel(&n, &f.o);
    assert_eq!(f.cl().refund(&n, &f.a), 25);
    assert_eq!(f.cl().refundable(&n, &f.b), 0);
    assert_eq!(f.balance(&f.c), 150);
}
#[test]
fn expiry_refunds_without_admin() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    assert_eq!(
        f.cl().try_expire(&n),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::TooEarly as u32
        )))
    );
    f.e.ledger().with_mut(|l| l.timestamp = 600);
    assert!(f.cl().try_release(&n, &f.cl().plan(&n).current).is_err());
    assert_eq!(f.cl().refundable(&n, &f.a), 60);
    assert_eq!(f.cl().refund(&n, &f.a), 60);
    assert_eq!(f.cl().plan(&n).state, State::Expired);
}
#[test]
fn pending_expiry() {
    let f = F::new();
    let n = f.create();
    f.e.ledger().with_mut(|l| l.timestamp = 600);
    assert!(f.cl().try_accept(&n, &f.c, &true).is_err());
    f.cl().expire(&n);
    assert_eq!(f.cl().stage(&n, &0), Stage::Refundable);
}
#[test]
fn topup_requires_approval() {
    let f = F::new();
    let n = f.active();
    f.cl().propose_topup(&n, &f.c, &f.item(50, 550));
    assert_eq!(f.cl().plan(&n).total, 600);
    assert_eq!(f.cl().plan(&n).schedule.len(), 4);
    assert!(f.cl().try_contribute(&n, &4, &f.a, &1).is_err());
    f.cl().decide_topup(&n, &f.o, &true);
    assert_eq!(f.cl().plan(&n).total, 650);
    assert_eq!(f.cl().plan(&n).schedule.get(0).unwrap().amount, 150);
    assert_eq!(f.cl().plan(&n).schedule.len(), 5);
    assert_eq!(
        f.cl().try_propose_topup(&n, &f.c, &f.item(50, 560)),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::TopupUsed as u32
        )))
    );
}
#[test]
fn rejected_topup_unchanged() {
    let f = F::new();
    let n = f.active();
    f.cl().propose_topup(&n, &f.c, &f.item(50, 550));
    f.cl().decide_topup(&n, &f.o, &false);
    assert_eq!(f.cl().plan(&n).total, 600);
    assert!(f.cl().plan(&n).topup.is_empty());
}
#[test]
fn pause_never_moves_money_and_requires_response() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.approved(n);
    f.cl().pause(&n, &f.o);
    assert_eq!(f.balance(&f.id), 150);
    assert_eq!(
        f.cl().try_release(&n, &f.cl().plan(&n).current),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::Paused as u32
        )))
    );
    assert_eq!(
        f.cl().try_resume(&n, &f.o),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NoResponse as u32
        )))
    );
    f.cl().respond(&n, &f.c);
    f.cl().resume(&n, &f.o);
    assert!(f.cl().try_release(&n, &f.cl().plan(&n).current).is_err());
    f.approved(n);
    f.cl().release(&n, &f.cl().plan(&n).current);
}
#[test]
fn completion_terminal() {
    let f = F::new();
    let n = f.active();
    for i in 0..4 {
        f.cl().contribute(&n, &i, &f.a, &150);
        f.approved(n);
        f.cl().release(&n, &f.cl().plan(&n).current);
    }
    assert_eq!(f.cl().plan(&n).state, State::Completed);
    assert_eq!(f.balance(&f.c), 600);
    assert!(f.cl().try_cancel(&n, &f.o).is_err());
    assert!(f.cl().try_release(&n, &f.cl().plan(&n).current).is_err());
}
#[test]
fn events_emitted() {
    use soroban_sdk::events::Event;
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.approved(n);
    f.cl().release(&n, &f.cl().plan(&n).current);
    assert_eq!(
        f.e.events().all().filter_by_contract(&f.id).events(),
        &[PlanEvent {
            id: n,
            transition: String::from_str(&f.e, "released"),
            index: 0
        }
        .to_xdr(&f.e, &f.id)]
    );
}

#[test]
fn topup_can_only_be_funded_after_original_schedule() {
    let f = F::new();
    let n = f.active();
    f.cl().propose_topup(&n, &f.c, &f.item(50, 550));
    f.cl().decide_topup(&n, &f.o, &true);
    assert!(f.cl().try_contribute(&n, &4, &f.a, &50).is_err());
    for i in 0..4 {
        f.cl().contribute(&n, &i, &f.a, &150);
        f.approved(n);
        f.cl().release(&n, &f.cl().plan(&n).current);
    }
    assert_eq!(f.cl().plan(&n).state, State::Active);
    f.cl().contribute(&n, &4, &f.b, &50);
    f.approved(n);
    f.cl().release(&n, &f.cl().plan(&n).current);
    assert_eq!(f.balance(&f.c), 650);
    assert_eq!(f.cl().plan(&n).state, State::Completed);
}

#[test]
fn plans_cannot_spend_each_others_escrow() {
    let f = F::new();
    let a = f.active();
    let b = f.active();
    f.fund(a);
    f.approved(b);
    assert!(f.cl().try_release(&b, &f.cl().plan(&b).current).is_err());
    f.cl().cancel(&a, &f.o);
    f.cl().refund(&a, &f.a);
    f.cl().refund(&a, &f.b);
    assert_eq!(f.balance(&f.id), 0);
    assert_eq!(f.balance(&f.c), 0);
    assert_eq!(f.cl().plan(&b).state, State::Active);
}

#[test]
fn organiser_and_clinic_actions_require_signatures() {
    let f = F::new();
    let n = f.active();
    f.e.mock_auths(&[]);
    assert!(f
        .cl()
        .try_confirm(&n, &f.cl().plan(&n).current, &f.c)
        .is_err());
    assert!(f
        .cl()
        .try_approve(&n, &f.cl().plan(&n).current, &f.o)
        .is_err());
    assert!(f.cl().try_cancel(&n, &f.o).is_err());
    assert!(f.cl().try_contribute(&n, &0, &f.a, &10).is_err());
    assert!(f
        .cl()
        .try_propose_topup(&n, &f.c, &f.item(50, 550))
        .is_err());
}

#[test]
fn expiry_stops_every_money_in_and_release_path() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.approved(n);
    f.e.ledger().with_mut(|l| l.timestamp = 600);
    assert!(f.cl().try_contribute(&n, &0, &f.a, &1).is_err());
    assert!(f
        .cl()
        .try_confirm(&n, &f.cl().plan(&n).current, &f.c)
        .is_err());
    assert!(f
        .cl()
        .try_approve(&n, &f.cl().plan(&n).current, &f.o)
        .is_err());
    assert!(f.cl().try_release(&n, &f.cl().plan(&n).current).is_err());
    assert_eq!(f.cl().refund(&n, &f.a), 60);
    assert_eq!(f.cl().refund(&n, &f.b), 90);
    assert_eq!(f.balance(&f.id), 0);
}
#[test]
fn token_transfer_failure_rolls_back() {
    let f = F::new();
    let n = f.active();
    let poor = Address::generate(&f.e);
    assert!(f.cl().try_contribute(&n, &0, &poor, &10).is_err());
    assert_eq!(f.cl().plan(&n).schedule.get(0).unwrap().funded, 0);
    assert_eq!(f.cl().contribution(&n, &0, &poor), 0);
}
#[test]
fn arithmetic_overflow_rejected() {
    let f = F::new();
    assert_eq!(
        f.cl().try_create(
            &f.o,
            &f.c,
            &i128::MAX,
            &vec![&f.e, f.item(i128::MAX, 200), f.item(1, 300)],
            &BytesN::from_array(&f.e, &[0; 32]),
            &600
        ),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::Overflow as u32
        )))
    );
}

#[test]
fn stale_approvals_and_release_cannot_target_next_instalment() {
    let f = F::new();
    let n = f.active();
    f.fund(n);
    f.approved(n);
    f.cl().release(&n, &0);
    assert!(f.cl().try_confirm(&n, &0, &f.c).is_err());
    assert!(f.cl().try_approve(&n, &0, &f.o).is_err());
    assert!(f.cl().try_release(&n, &0).is_err());
    let next = f.cl().plan(&n).schedule.get(1).unwrap();
    assert!(!next.clinic_ok);
    assert!(!next.organiser_ok);
    assert_eq!(f.balance(&f.c), 150);
}

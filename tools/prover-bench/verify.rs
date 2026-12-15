// Compiled only into the temporary benchmark checkout.
type Check = Box<dyn FnOnce() -> bool + Send>;
static CHECKS: std::sync::Mutex<Vec<Check>> = std::sync::Mutex::new(Vec::new());

fn prove<C: arxon_zk::circuit::ArxonCircuit + 'static>(
    witnesses: &[C::Witness],
    rng: impl RngCore,
) -> Result<Vec<u8>, arxon_zk::ProveError> {
    let proof = arxon_zk::prove::<C>(witnesses, rng)?;
    let rows = arxon_zk::prover::public_rows::<C>(witnesses);
    let bytes = proof.clone();
    CHECKS.lock().unwrap().push(Box::new(move || {
        arxon_zk::verify::<C>(&bytes, &rows).is_ok()
    }));
    Ok(proof)
}

pub fn verify_benchmark(expected: usize) -> Result<(), String> {
    let checks = std::mem::take(&mut *CHECKS.lock().unwrap());
    if checks.len() != expected || !checks.into_iter().all(|verify| verify()) {
        return Err("proof verification failed".into());
    }
    Ok(())
}

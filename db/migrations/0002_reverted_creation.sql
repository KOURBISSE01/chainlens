-- Une création révertée n'a ni destinataire ni contrat déployé.
ALTER TABLE transactions DROP CONSTRAINT tx_created_exclusive,
  ADD CONSTRAINT tx_created_exclusive CHECK (
    (contract_address IS NOT NULL) = (to_address IS NULL AND status = 'success')
  );

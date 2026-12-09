-- Données de départ du labo Blueprint.
CREATE TABLE items (
  id    integer PRIMARY KEY,
  name  text    NOT NULL,
  price integer NOT NULL
);
INSERT INTO items (id, name, price)
SELECT i, 'Produit ' || i, 1000 + i FROM generate_series(1, 10000) AS i;

CREATE TABLE payments (
  id              bigserial PRIMARY KEY,
  idempotency_key text UNIQUE,
  amount          integer NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE seats (
  id      integer PRIMARY KEY,
  status  text NOT NULL DEFAULT 'free',
  held_by text
);
INSERT INTO seats (id) SELECT generate_series(1, 100);

-- Une ligne par réservation réussie : deux lignes pour une même place = survente.
CREATE TABLE seat_holds (
  seat_id integer NOT NULL,
  user_id text    NOT NULL,
  at      timestamptz NOT NULL DEFAULT now()
);

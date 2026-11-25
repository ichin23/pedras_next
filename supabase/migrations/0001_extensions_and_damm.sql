-- Phase 2 Migration 0001: Extensions and Damm Check-Digit Validator
-- Mirrors cdigit's exact 10x10 totally anti-symmetric Damm quasigroup table.

CREATE SCHEMA IF NOT EXISTS extensions;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.is_valid_damm(p_code text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
DECLARE
  v_table constant smallint[10][10] := ARRAY[
    ARRAY[0, 3, 1, 7, 5, 9, 8, 6, 4, 2],
    ARRAY[7, 0, 9, 2, 1, 5, 4, 8, 6, 3],
    ARRAY[4, 2, 0, 6, 8, 7, 1, 3, 5, 9],
    ARRAY[1, 7, 5, 0, 9, 8, 3, 4, 2, 6],
    ARRAY[6, 1, 2, 3, 0, 4, 5, 9, 7, 8],
    ARRAY[3, 6, 7, 4, 2, 0, 9, 5, 8, 1],
    ARRAY[5, 8, 6, 9, 7, 2, 0, 1, 3, 4],
    ARRAY[8, 9, 4, 5, 3, 6, 2, 0, 1, 7],
    ARRAY[9, 4, 3, 8, 6, 1, 7, 2, 0, 5],
    ARRAY[2, 5, 8, 1, 4, 3, 6, 7, 9, 0]
  ];
  v_interim integer := 0;
  v_len integer;
  v_digit integer;
  i integer;
BEGIN
  IF p_code !~ '^[0-9]{2,}$' THEN
    RETURN false;
  END IF;

  v_len := char_length(p_code);
  FOR i IN 1..v_len LOOP
    v_digit := ascii(substr(p_code, i, 1)) - 48;
    v_interim := v_table[v_interim + 1][v_digit + 1];
  END LOOP;

  RETURN v_interim = 0;
END;
$$;

REVOKE ALL ON FUNCTION public.is_valid_damm(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_valid_damm(text) TO authenticated, service_role;

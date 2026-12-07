-- pos_sync_client: persist fridge_number from payload
do $$ declare d text; begin
  select pg_get_functiondef('public.pos_sync_client(jsonb)'::regprocedure) into d;
  if position('fridge_number' in d) = 0 then
    d := replace(d, E'  RETURN v_id;', E'  IF p_payload ? ''fridge_number'' THEN\n    UPDATE public.clients SET fridge_number = NULLIF(upper(btrim(p_payload->>''fridge_number'')), '''') WHERE id = v_id;\n  END IF;\n  RETURN v_id;');
    execute d;
  end if;
end $$;

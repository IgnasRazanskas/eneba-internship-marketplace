-- 0003: helpers for product search.
-- Search compares accent-folded, lowercased text, so "pokemon" finds "Pokémon" and "ragnarok" finds "Ragnarök".

CREATE EXTENSION IF NOT EXISTS unaccent;

-- search_normalize('Pokémon Scarlet') = 'pokemon scarlet'.
-- unaccent() itself is only STABLE (its dictionary could change). This wrapper names the dictionary
-- explicitly and is declared IMMUTABLE, the usual pattern so it could also back an expression index later.
CREATE FUNCTION search_normalize(input text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
AS $$
    SELECT lower(public.unaccent('public.unaccent'::regdictionary, input))
$$;

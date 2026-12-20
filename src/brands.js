// Everything the advisor knows about SOBRI, in one folder: data/brands/sobri.
import profile from '../data/brands/sobri/brand.json';
import guidance from '../data/brands/sobri/guidance.md';
import knowledge from '../data/brands/sobri/product-knowledge.json';
import catalog from '../data/brands/sobri/catalog.json';
import interview from '../data/brands/sobri/interview.json';
import outcomes from '../data/brands/sobri/outcomes.json';

const SOBRI = { id: 'sobri', profile, guidance, knowledge, catalog, interview, outcomes };

export const getBrand = () => SOBRI;

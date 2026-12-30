# SQL/DuckDB Data Explorer

**This feature is currently undergoing development. Stay tuned for updates!**

The new SQL data explorer provides a DuckDB instance where you can use SQL to transform and add data to the map.

To try it, open [kepler.gl/demo?duckdb=true](https://kepler.gl/demo?duckdb=true) and click the **SQL** button in the map controls.

![SQL Data Explorer](https://4sq-studio-public.s3.us-west-2.amazonaws.com/statics/keplergl/images/kepler-duck-db.png 'SQL Data Explorer')

You will need local data (i.e. data upload for your machine) or data accessible via a remote URL.

Any dataset already added to kepler can be accessed via SQL editor by selecting it via its name in kepler. For instance, if your dataset is named `world-cities.csv`, you can select the entire dataset by writing `SELECT * FROM 'world-cities.csv'`.

If several datasets have the same name, the first one keeps it and the others get a numeric suffix, such as `world-cities.csv_1`. The schema panel lists the names to use. When the first dataset is removed or replaced, the next one takes over the name. Removing a dataset from the map also drops its table.

The data does not need to be pre-loaded to kepler -- you may also select data remotely via SQL. The following example loads earthquake data from our sample data repository:

```
SELECT * FROM 'https://raw.githubusercontent.com/keplergl/kepler.gl-data/refs/heads/master/earthquakes/data.csv'
```

Once you have a data selection you are satisfied with, click **Add to Map**. Your new dataset will be added to kepler. If you have a column that contains recognizable geography data, (i.e. lat/lng columns or polygon geometries), layers will automatically be created.

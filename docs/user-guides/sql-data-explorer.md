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

## Calculated columns

With DuckDB enabled, you can add a column to a local dataset with a SQL expression:

1. Open the dataset's table and click **Add column**.
2. Enter a column name and a DuckDB SQL expression that returns one value per row.
3. Click **Add column**. Layers, filters and tooltips that use the dataset are kept.

| Expression | Result |
| --- | --- |
| `price / area` | Math on other columns |
| `date_trunc('hour', pickup_time)` | Start of the hour |
| `price - avg(price) OVER (PARTITION BY city)` | Difference from the city's average |
| `SELECT r.name FROM "regions.csv" r WHERE r.id = region_id` | A value looked up in another dataset |

Put column names that contain spaces or special characters in double quotes, such as `"trip distance"`. Aggregates need a window: use `avg(price) OVER ()`, not `avg(price)`.

The values are calculated once. They are saved with the map, but the expression is not, and they do not change when the source columns change. The map stores integers above 2^53 as rounded numbers, so expressions see the rounded values too.
